/**
 * Which existing channel does each job. The bot keeps the server's own layout: it finds channels by name
 * ("welcome", "rules", "mod-log", ...), and an admin can point any job elsewhere with /setup channel.
 */
export const JOBS = ['welcome', 'rules', 'roles', 'announcements', 'status', 'help', 'modlog'] as const;
export type Job = (typeof JOBS)[number];

export const JOB_LABEL: Record<Job, string> = {
  welcome: 'Welcome messages', rules: 'Rules (linked in the welcome)', roles: 'Role picker', announcements: 'Patch notes and big news',
  status: 'Server up/down and new #1 posts', help: 'Automatic answers to questions', modlog: 'Moderation log (staff only)',
};

/** Name fragments per job, best first. Channel names may carry emoji or decorations ("📜・rules"). */
const HINTS: Record<Job, string[]> = {
  welcome: ['welcome', 'arrivals', 'introductions', 'general'],
  rules: ['rules', 'rule', 'code-of-conduct', 'guidelines', 'info'],
  roles: ['roles', 'role', 'pick-roles', 'self-roles'],
  announcements: ['announcements', 'announcement', 'news', 'updates', 'patch-notes', 'changelog'],
  status: ['server-status', 'status', 'game-news', 'bot', 'announcements', 'news'],
  help: ['help', 'support', 'questions', 'faq', 'ask'],
  modlog: ['mod-log', 'modlog', 'mod-logs', 'audit', 'staff-log', 'logs', 'mods', 'staff', 'moderators'],
};

export interface ChannelInfo { id: string; name: string }

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Best guess for every job not already set. Never assigns one channel to both welcome and help or modlog. */
export function detect(channels: ChannelInfo[], already: Partial<Record<Job, string>> = {}): Partial<Record<Job, string>> {
  const out: Partial<Record<Job, string>> = { ...already };
  for (const job of JOBS) {
    if (out[job] && channels.some((c) => c.id === out[job])) continue;
    delete out[job];
    for (const hint of HINTS[job]) {
      const h = norm(hint);
      const c = channels.find((x) => norm(x.name) === h) ?? channels.find((x) => norm(x.name).split('-').includes(h) || norm(x.name).endsWith(h));
      if (c && !(job === 'modlog' && (c.id === out.welcome || c.id === out.help))) { out[job] = c.id; break; }
    }
  }
  return out;
}
