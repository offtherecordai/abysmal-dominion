import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detect } from '../server/discord-bot/src/channels';
import { matchTopic, topics } from '../server/discord-bot/src/faq';
import { boardText, escapeMd } from '../server/discord-bot/src/game';
import { FloodTracker, badLanguage, judge, penalty } from '../server/discord-bot/src/moderate';
import { parseNotes, unposted } from '../server/discord-bot/src/notes';

const msg = (text: string, extra: Partial<Parameters<typeof judge>[0]> = {}) => judge({ text, mentions: 0, mentionsEveryone: false, hasLink: /https?:\/\//.test(text), staff: false, ...extra });

describe('discord moderation', () => {
  it('separates slurs from swearing, and leaves innocent words alone', () => {
    expect(badLanguage('you are a f a g g o t')).toBe('slur');
    expect(badLanguage('kys')).toBe('slur');
    expect(badLanguage('N1GGER')).toBe('slur');
    expect(badLanguage('what the fuck')).toBe('profanity');
    expect(badLanguage('sh!t happens')).toBe('profanity');
    expect(badLanguage('oh shit!')).toBe('profanity');
    expect(badLanguage('Hi!! Welcome!')).toBeNull();
    for (const ok of ['I love grapes', 'Scunthorpe United', 'Dickens wrote it', 'skyscraper', 'therapist', 'shiitake mushrooms', 'class assignment', 'the sky is blue']) expect(badLanguage(ok), ok).toBeNull();
  });

  it('removes scams at once and spares real Discord links', () => {
    expect(msg('free nitro here https://dlscord-gift.com/abc')).toMatchObject({ rule: 'scam', severe: true });
    expect(msg('claim https://steamcommunlty.com/gift/1')).toMatchObject({ rule: 'scam' });
    expect(msg('@everyone check this https://x.example', { mentionsEveryone: true })).toMatchObject({ rule: 'scam' });
    expect(msg('patch notes https://discord.com/channels/1/2')).toBeNull();
    expect(msg('join us discord.gg/abc123')).toMatchObject({ rule: 'invite', strike: true });
    expect(msg('hi', { mentions: 8 })).toMatchObject({ rule: 'mentions' });
    expect(msg('what the fuck')).toMatchObject({ rule: 'profanity', strike: false });
    expect(msg('free nitro https://dlscord-gift.com', { staff: true })).toBeNull();
    expect(msg('Anyone up for a raid at 21:00?')).toBeNull();
  });

  it('catches flooding and copy-paste spam', () => {
    const f = new FloodTracker();
    expect([0, 1, 2, 3].map((i) => f.check('u', `msg ${i}`, i * 1000)).every((v) => v === null)).toBe(true);
    expect(f.check('u', 'msg 4', 4000)).toMatchObject({ rule: 'flood' });
    const g = new FloodTracker();
    expect(g.check('u', 'buy gold', 0)).toBeNull();
    expect(g.check('u', 'buy gold', 20_000)).toBeNull();
    expect(g.check('u', 'Buy Gold ', 40_000)).toMatchObject({ rule: 'repeat' });
    expect(g.check('v', 'buy gold', 40_000)).toBeNull(); // per author
  });

  it('escalates: warning, 10 minutes, 1 hour', () => {
    expect(penalty(1)).toMatchObject({ timeoutMs: 0 });
    expect(penalty(2).timeoutMs).toBe(600_000);
    expect(penalty(3).timeoutMs).toBe(3_600_000);
    expect(penalty(1, true).timeoutMs).toBe(3_600_000);
  });
});

describe('discord help and setup', () => {
  const faq = topics('https://play.example');
  it('answers clear questions and stays out of chatter', () => {
    expect(matchTopic('How do I get my account back on my new phone?', faq)?.id).toBe('recovery');
    expect(matchTopic("I bought crystals but didn't receive them", faq)?.id).toBe('purchase');
    expect(matchTopic('how can i get a refund', faq)?.id).toBe('refund');
    expect(matchTopic('how do I join a covenant?', faq)?.id).toBe('covenant');
    expect(matchTopic('lol nice', faq)).toBeNull();
    expect(matchTopic('my covenant just won the war', faq)).toBeNull();
  });

  it('finds existing channels by name, emoji and decorations included', () => {
    const ch = [
      { id: '1', name: '👋・welcome' }, { id: '2', name: '📜rules' }, { id: '3', name: 'announcements' },
      { id: '4', name: 'general' }, { id: '5', name: 'help-desk' }, { id: '6', name: 'mod-log' }, { id: '7', name: 'get-roles' },
    ];
    expect(detect(ch)).toEqual({ welcome: '1', rules: '2', announcements: '3', status: '3', help: '5', modlog: '6', roles: '7' });
    expect(detect(ch, { help: '4' }).help).toBe('4'); // an admin's choice wins
    expect(detect(ch, { help: 'gone' }).help).toBe('5'); // a deleted channel is re-detected
    expect(detect([{ id: '9', name: 'chat' }])).toEqual({});
  });

  it('escapes names so nobody can ping or inject markdown through a commander name', () => {
    expect(escapeMd('@everyone')).toBe('@​everyone');
    expect(escapeMd('**big**')).toBe('\\*\\*big\\*\\*');
    expect(boardText([{ rank: 1, name: 'Vex', value: 12_345 }, { rank: 2, name: 'Moor', value: 999 }], 'power')).toMatch(/🥇 \*\*Vex\*\* · 12K power\n🥈 \*\*Moor\*\* · 999 power/);
    expect(boardText([], 'power')).toMatch(/No commanders/);
  });
});

describe('patch notes', () => {
  it('first run posts the newest entry only, later runs post only new entries, oldest first', () => {
    const notes = [{ id: 'b', date: '', title: 'B', notes: [] }, { id: 'a', date: '', title: 'A', notes: [] }];
    expect(unposted(notes, undefined)).toEqual({ post: [notes[0]], remember: ['b', 'a'] });
    const more = [{ id: 'd', date: '', title: 'D', notes: [] }, { id: 'c', date: '', title: 'C', notes: [] }, ...notes];
    expect(unposted(more, ['b', 'a']).post.map((n) => n.id)).toEqual(['c', 'd']);
  });

  it('the shipped patch notes are valid', () => {
    const notes = parseNotes(readFileSync(new URL('../public/patch-notes.json', import.meta.url), 'utf8'));
    expect(notes.length).toBeGreaterThan(0);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) { expect(n.notes.length).toBeGreaterThan(0); expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/); }
  });
});
