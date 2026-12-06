/**
 * The Abysmal Dominion Discord bot. Runs next to the game server (docker compose service `discord-bot`) and:
 *  - moderates every channel (moderate.ts), logging what it did to the staff channel;
 *  - welcomes new members and runs a role picker (platform and region);
 *  - answers /leaderboard, /status, /play and /faq from the live game, and common questions in the help channel;
 *  - posts patch notes, server up/down and a new #1 commander.
 * Setup and channel choices: docs/discord-bot.md. Admins adjust it with /setup.
 */
import { readFileSync } from 'node:fs';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags, Partials,
  PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, type Guild, type GuildMember, type Message, type PartialMessage,
  type SendableChannels,
} from 'discord.js';
import { JOBS, JOB_LABEL, detect, type Job } from './channels';
import { matchTopic, topics } from './faq';
import { BOARD_LABEL, GameClient, boardText, escapeMd } from './game';
import { FloodTracker, STRIKE_WINDOW_MS, judge, penalty, type Verdict } from './moderate';
import { parseNotes, unposted } from './notes';
import { StateFile } from './state';

const env = (k: string, d = '') => process.env[k]?.trim() || d;
const TOKEN = env('DISCORD_TOKEN');
const ONLY_GUILD = env('DISCORD_GUILD_ID');
const GAME_URL = env('GAME_URL', 'https://play.abysmaldominion.com');
const game = new GameClient(env('NAKAMA_URL', 'http://nakama:7350'), env('NAKAMA_HTTP_KEY'));
const state = new StateFile(env('BOT_STATE', '/data/state.json'));
const NOTES_FILE = env('PATCH_NOTES', '/game/patch-notes.json');
const FAQ = topics(GAME_URL);
const COLOR = 0x22d3ee;

/** Self-assignable roles: created if missing, never given any permission. */
const ROLE_GROUPS: { title: string; roles: string[] }[] = [
  { title: 'Where do you play?', roles: ['iOS', 'Android', 'Web'] },
  { title: 'Your region', roles: ['Americas', 'Europe', 'Asia-Pacific'] },
];
const ALL_ROLES = ROLE_GROUPS.flatMap((g) => g.roles);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Message],
});
const flood = new FloodTracker();
const helped = new Map<string, number>();

const ours = (g: Guild | null): g is Guild => !!g && (!ONLY_GUILD || g.id === ONLY_GUILD);
const channelFor = (g: Guild, job: Job) => state.data.channels[g.id]?.[job];
async function sendTo(g: Guild, job: Job, content: string | { embeds: EmbedBuilder[]; components?: ActionRowBuilder<ButtonBuilder>[] }) {
  const id = channelFor(g, job);
  if (!id) return null;
  const ch = await g.channels.fetch(id).catch(() => null);
  if (!ch?.isSendable()) return null;
  return ch.send(typeof content === 'string' ? { content, allowedMentions: { parse: [] } } : { ...content, allowedMentions: { parse: [] } }).catch((e) => { console.warn(`[${job}] send failed: ${e}`); return null; });
}

// ---------------------------------------------------------------- Startup

async function start() {
  client.once(Events.ClientReady, async (c) => {
    console.log(`Discord bot signed in as ${c.user.tag}`);
    for (const g of c.guilds.cache.values()) if (ours(g)) await prepareGuild(g);
    setInterval(() => void healthLoop(), 60_000);
    setInterval(() => void topLoop(), 10 * 60_000);
    setInterval(() => void notesLoop(), 2 * 60_000);
    setInterval(() => flood.sweep(Date.now()), 10 * 60_000);
    void topLoop(); void notesLoop();
  });
  client.on(Events.GuildCreate, (g) => { if (ours(g)) void prepareGuild(g); });
  client.on(Events.MessageCreate, (m) => void onMessage(m));
  client.on(Events.MessageUpdate, (_old, m) => void onMessage(m));
  client.on(Events.GuildMemberAdd, (m) => void welcome(m));
  client.on(Events.InteractionCreate, (i) => {
    if (i.isChatInputCommand()) void onCommand(i).catch((e) => { console.warn('command failed', e); void replyOnce(i, 'Something went wrong. Please try again.'); });
    else if (i.isButton() && i.customId.startsWith('role:')) void onRoleButton(i.customId.slice(5), i);
  });
  await login();
}

/** A wrong token is reported and left alone; a network problem is retried every minute. */
async function login() {
  try { await client.login(TOKEN); }
  catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'TokenInvalid') { console.error('DISCORD_TOKEN is wrong: copy the token again from the Discord Developer Portal (Bot → Reset Token). The bot is idle.'); return; }
    if (code === 'DisallowedIntents') { console.error('Turn on SERVER MEMBERS INTENT and MESSAGE CONTENT INTENT in the Developer Portal (Bot page), then restart the bot. The bot is idle.'); return; }
    console.warn(`Could not reach Discord (${e instanceof Error ? e.message : e}); retrying in a minute.`);
    setTimeout(() => void login(), 60_000);
  }
}

async function prepareGuild(g: Guild) {
  const text = (await g.channels.fetch()).filter((c) => c?.type === ChannelType.GuildText || c?.type === ChannelType.GuildAnnouncement);
  state.data.channels[g.id] = detect([...text.values()].map((c) => ({ id: c!.id, name: c!.name })), state.data.channels[g.id]);
  state.save();
  await g.commands.set(COMMANDS.map((c) => c.toJSON()));
  const found = JOBS.map((j) => `${j}=${channelFor(g, j) ? `#${g.channels.cache.get(channelFor(g, j)!)?.name}` : '-'}`).join(' ');
  console.log(`Ready in "${g.name}": ${found}`);
}

// ---------------------------------------------------------------- Moderation and help

async function onMessage(m: Message | PartialMessage) {
  if (m.partial) m = await m.fetch().catch(() => m);
  if (m.partial || m.author.bot || !ours(m.guild) || !m.member || m.system) return;
  const staff = m.member.permissions.has(PermissionFlagsBits.ManageMessages);
  const text = m.content ?? '';
  const verdict = judge({ text, mentions: m.mentions.users.size + m.mentions.roles.size, mentionsEveryone: /@(everyone|here)\b/.test(text), hasLink: /https?:\/\//i.test(text), staff })
    ?? (staff || m.editedTimestamp ? null : flood.check(m.author.id, text, Date.now()));
  if (verdict) { await enforce(m as Message, verdict); return; }
  if (m.channelId === channelFor(m.guild, 'help') && !m.editedTimestamp) await autoHelp(m as Message);
}

async function enforce(m: Message, v: Verdict) {
  const g = m.guild!, member = m.member!;
  await m.delete().catch(() => undefined);
  let outcome = 'message removed';
  if (v.strike) {
    const n = state.strike(member.id, Date.now(), STRIKE_WINDOW_MS);
    const p = penalty(n, v.severe);
    outcome = `strike ${n} in 24h · ${p.label}`;
    if (p.timeoutMs && member.moderatable) await member.timeout(p.timeoutMs, `Abysmal Dominion bot: ${v.rule}`).catch(() => undefined);
  }
  if (m.channel.isSendable()) {
    const note = await m.channel.send({ content: `${member}, ${v.note}`, allowedMentions: { users: [member.id] } }).catch(() => null);
    if (note) setTimeout(() => void note.delete().catch(() => undefined), 15_000);
  }
  const shown = (m.content ?? '').slice(0, 900).replace(/`/g, "'");
  await sendTo(g, 'modlog', { embeds: [new EmbedBuilder().setColor(v.severe ? 0xf43f5e : 0xf59e0b).setTitle(`Removed: ${v.rule}`)
    .setDescription(`**Who:** ${member} (${escapeMd(member.user.tag)})\n**Where:** <#${m.channelId}>\n**Result:** ${outcome}\n\`\`\`${shown || '(no text)'}\`\`\``).setTimestamp()] });
}

async function autoHelp(m: Message) {
  const topic = matchTopic(m.content, FAQ);
  if (!topic) return;
  const key = `${m.author.id}:${topic.id}`, now = Date.now();
  if ((helped.get(key) ?? 0) > now - 10 * 60_000) return;
  helped.set(key, now);
  await m.reply({ embeds: [faqEmbed(topic.id).setFooter({ text: 'Not what you needed? A moderator will help you here.' })], allowedMentions: { repliedUser: false } }).catch(() => undefined);
}
function faqEmbed(id: string) {
  const t = FAQ.find((x) => x.id === id) ?? FAQ[0];
  return new EmbedBuilder().setColor(COLOR).setTitle(t.title).setDescription(t.answer);
}

// ---------------------------------------------------------------- Welcome and roles

async function welcome(member: GuildMember) {
  if (!ours(member.guild) || member.user.bot) return;
  const g = member.guild, rules = channelFor(g, 'rules'), roles = channelFor(g, 'roles'), help = channelFor(g, 'help');
  const lines = [
    `Welcome to the deep, ${member}! 🌊`,
    rules ? `Please read <#${rules}> first.` : '',
    roles ? `Pick your platform and region in <#${roles}>.` : '',
    help ? `Questions? Ask in <#${help}>.` : '',
    `Play now: ${GAME_URL}`,
  ].filter(Boolean);
  const id = channelFor(g, 'welcome');
  const ch = id ? await g.channels.fetch(id).catch(() => null) : null;
  if (ch?.isSendable()) await ch.send({ content: lines.join('\n'), allowedMentions: { users: [member.id] } }).catch(() => undefined);
}

async function ensureRoles(g: Guild) {
  const have = await g.roles.fetch();
  for (const name of ALL_ROLES) if (!have.some((r) => r.name === name)) await g.roles.create({ name, permissions: [], mentionable: false, reason: 'Abysmal Dominion role picker' });
}

async function postRolePicker(ch: SendableChannels, g: Guild) {
  await ensureRoles(g);
  const rows = ROLE_GROUPS.map((grp) => new ActionRowBuilder<ButtonBuilder>().addComponents(grp.roles.map((r) => new ButtonBuilder().setCustomId(`role:${r}`).setLabel(r).setStyle(ButtonStyle.Secondary))));
  const embed = new EmbedBuilder().setColor(COLOR).setTitle('Pick your roles')
    .setDescription(ROLE_GROUPS.map((grp) => `**${grp.title}** ${grp.roles.join(' · ')}`).join('\n') + '\n\nTap a button to add the role, tap again to remove it.');
  await ch.send({ embeds: [embed], components: rows });
}

async function onRoleButton(name: string, i: import('discord.js').ButtonInteraction) {
  if (!ALL_ROLES.includes(name) || !i.inCachedGuild()) return;
  const role = i.guild.roles.cache.find((r) => r.name === name);
  if (!role) { await i.reply({ content: 'That role is missing: ask an admin to run /setup roles again.', flags: MessageFlags.Ephemeral }); return; }
  const has = i.member.roles.cache.has(role.id);
  try {
    if (has) await i.member.roles.remove(role); else await i.member.roles.add(role);
    await i.reply({ content: has ? `Removed **${name}**.` : `Added **${name}**.`, flags: MessageFlags.Ephemeral });
  } catch {
    await i.reply({ content: 'I could not change that role. An admin needs to move my role above the platform and region roles.', flags: MessageFlags.Ephemeral });
  }
}

// ---------------------------------------------------------------- Slash commands

const COMMANDS = [
  new SlashCommandBuilder().setName('leaderboard').setDescription('Top 10 commanders right now')
    .addStringOption((o) => o.setName('board').setDescription('Which ranking').addChoices({ name: 'Power', value: 'power' }, { name: 'Obelisk level', value: 'obelisk' })),
  new SlashCommandBuilder().setName('status').setDescription('Is the game server up, and how big is the world?'),
  new SlashCommandBuilder().setName('play').setDescription('Where to play Abysmal Dominion'),
  new SlashCommandBuilder().setName('faq').setDescription('Answers to common questions')
    .addStringOption((o) => o.setName('topic').setDescription('What do you need?').setRequired(true).addChoices(...FAQ.map((t) => ({ name: t.title.slice(0, 100), value: t.id })))),
  new SlashCommandBuilder().setName('setup').setDescription('Configure the bot (admins)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setDMPermission(false)
    .addSubcommand((s) => s.setName('show').setDescription('Show which channel does which job'))
    .addSubcommand((s) => s.setName('channel').setDescription('Choose the channel for a job')
      .addStringOption((o) => o.setName('job').setDescription('The job').setRequired(true).addChoices(...JOBS.map((j) => ({ name: JOB_LABEL[j], value: j }))))
      .addChannelOption((o) => o.setName('channel').setDescription('Leave empty to turn the job off').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand((s) => s.setName('roles').setDescription('Post the platform and region role picker in this channel')),
];

async function replyOnce(i: ChatInputCommandInteraction, content: string) {
  if (i.replied || i.deferred) await i.editReply({ content }).catch(() => undefined); else await i.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
}

async function onCommand(i: ChatInputCommandInteraction) {
  if (!ours(i.guild)) return;
  const g = i.guild;
  switch (i.commandName) {
    case 'leaderboard': {
      const board = (i.options.getString('board') ?? 'power') as 'power' | 'obelisk';
      await i.deferReply();
      const rows = await game.leaderboard(board).catch(() => null);
      await i.editReply(rows ? { embeds: [new EmbedBuilder().setColor(COLOR).setTitle(`🏆 Top commanders · ${BOARD_LABEL[board]}`).setDescription(boardText(rows, board)).setURL(GAME_URL)] } : { content: 'The game server is not answering right now. Try `/status`.' });
      return;
    }
    case 'status': {
      await i.deferReply();
      const up = await game.healthy();
      const s = up ? await game.stats().catch(() => null) : null;
      const e = new EmbedBuilder().setColor(up ? 0x34d399 : 0xf43f5e).setTitle(up ? '🟢 Game server online' : '🔴 Game server unreachable');
      if (s) e.addFields({ name: 'Commanders', value: s.commanders.toLocaleString('en-US'), inline: true }, { name: 'Covenants', value: `${s.covenants}${s.covenantsCapped ? '+' : ''}`, inline: true });
      if (!up) e.setDescription('The team has been told. Your progress is safe: the game catches up when it reconnects.');
      await i.editReply({ embeds: [e] });
      return;
    }
    case 'play':
      await i.reply({ embeds: [faqEmbed('play')] });
      return;
    case 'faq':
      await i.reply({ embeds: [faqEmbed(i.options.getString('topic', true))] });
      return;
    case 'setup': {
      const sub = i.options.getSubcommand();
      if (sub === 'channel') {
        const job = i.options.getString('job', true) as Job, ch = i.options.getChannel('channel');
        const map = (state.data.channels[g.id] ??= {});
        if (ch) map[job] = ch.id; else delete map[job];
        state.save();
        await i.reply({ content: ch ? `${JOB_LABEL[job]} → <#${ch.id}>` : `${JOB_LABEL[job]}: turned off.`, flags: MessageFlags.Ephemeral });
      } else if (sub === 'roles') {
        if (!i.channel?.isSendable()) { await replyOnce(i, 'I cannot post in this channel.'); return; }
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        await postRolePicker(i.channel, g);
        const map = (state.data.channels[g.id] ??= {}); map.roles = i.channelId; state.save();
        await i.editReply('Role picker posted. Make sure my role sits above the platform and region roles in Server Settings → Roles.');
      } else {
        const lines = JOBS.map((j) => `**${JOB_LABEL[j]}:** ${channelFor(g, j) ? `<#${channelFor(g, j)}>` : '_off_'}`);
        await i.reply({ content: lines.join('\n'), flags: MessageFlags.Ephemeral });
      }
      return;
    }
  }
}

// ---------------------------------------------------------------- Automatic posts

function guilds() { return [...client.guilds.cache.values()].filter(ours); }

let fails = 0;
async function healthLoop() {
  const up = await game.healthy();
  fails = up ? 0 : fails + 1;
  if (!up && fails === 3 && !state.data.serverDown) {
    state.data.serverDown = true; state.save();
    for (const g of guilds()) await sendTo(g, 'status', { embeds: [new EmbedBuilder().setColor(0xf43f5e).setTitle('🔴 The game server is unreachable').setDescription('We are on it. Progress is safe: the game catches up when it reconnects.').setTimestamp()] });
  } else if (up && state.data.serverDown) {
    state.data.serverDown = false; state.save();
    for (const g of guilds()) await sendTo(g, 'status', { embeds: [new EmbedBuilder().setColor(0x34d399).setTitle('🟢 The game server is back online').setURL(GAME_URL).setTimestamp()] });
  }
}

async function topLoop() {
  const rows = await game.leaderboard('power').catch(() => null);
  const top = rows?.[0]?.name;
  if (!top || top === state.data.topPower) return;
  const before = state.data.topPower;
  state.data.topPower = top; state.save();
  if (!before) return; // first look: just remember
  for (const g of guilds()) await sendTo(g, 'status', { embeds: [new EmbedBuilder().setColor(0xfbbf24).setTitle('👑 New #1 commander').setDescription(`**${escapeMd(top)}** has overtaken **${escapeMd(before)}** at the top of the Power ranking.`).setURL(GAME_URL)] });
}

async function notesLoop() {
  let notes;
  try { notes = parseNotes(readFileSync(NOTES_FILE, 'utf8')); } catch { return; }
  const { post, remember } = unposted(notes, state.data.postedNotes);
  for (const n of post) {
    const e = new EmbedBuilder().setColor(COLOR).setTitle(`📜 ${n.title}`).setDescription(n.notes.map((l) => `• ${l}`).join('\n').slice(0, 4000)).setURL(GAME_URL).setFooter({ text: n.date });
    for (const g of guilds()) await sendTo(g, 'announcements', { embeds: [e] });
  }
  state.data.postedNotes = remember; state.save();
}

// ---------------------------------------------------------------- Go

if (!TOKEN) {
  // No token yet: stay idle instead of crash-looping the container. Add DISCORD_TOKEN to server/.env and recreate.
  console.log('DISCORD_TOKEN is not set: the Discord bot is idle. See docs/discord-bot.md.');
  setInterval(() => undefined, 1 << 30);
} else {
  setInterval(() => undefined, 1 << 30); // stay up while signing in or idle after a setup problem
  void start();
}
