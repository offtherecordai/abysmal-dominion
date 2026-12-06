/**
 * Answers to the questions players ask most, for /faq and for automatic replies in the help channel.
 * Keep them true to the game: each answer names the screen or page that really exists.
 */
export interface Topic { id: string; title: string; answer: string; keywords: string[] }

export function topics(game: string): Topic[] {
  return [
    { id: 'recovery', title: 'Get my account back / play on another device',
      answer: `Your account lives on your device. To keep it safe, open **Settings (⚙) → Account recovery → Create recovery code** and write the code down. On a new phone or browser, open the same screen and use **Restore** with that code.\nWithout a code made beforehand, a lost account cannot be recovered.`,
      keywords: ['recover', 'recovery', 'lost account', 'lost my account', 'lost progress', 'new phone', 'another device', 'switch device', 'transfer', 'restore', 'reinstall', 'cleared'] },
    { id: 'purchase', title: 'My purchase did not arrive',
      answer: `Close the game completely and open it again: a purchase that was interrupted is delivered the next time the game starts.\nStill missing after that? Post your **Player ID** (bottom of Settings ⚙) and the time of the purchase here, and a moderator will check it. Never post your recovery code or payment details.`,
      keywords: ['purchase', 'bought', 'paid', 'payment', 'did not receive', "didn't receive", 'not received', 'missing pack', 'crystals missing', 'charged'] },
    { id: 'refund', title: 'Refunds',
      answer: `Refunds go through the store you paid: **App Store** (reportaproblem.apple.com) or **Google Play** (your Play order history). The full policy: ${game}/legal/purchases.html`,
      keywords: ['refund', 'money back', 'chargeback', 'cancel purchase'] },
    { id: 'delete', title: 'Delete my account',
      answer: `Open **Settings (⚙) → Delete account**, type DELETE and confirm. It erases your commander for good and cannot be undone. Privacy details: ${game}/legal/privacy.html`,
      keywords: ['delete account', 'delete my account', 'remove my account', 'erase', 'gdpr', 'my data'] },
    { id: 'covenant', title: 'Join or found a Covenant',
      answer: `Open the **Covenant** tab: join any open Covenant from the list, or found your own for **500 Crystals** with a name and a tag. Covenant members get their own chat, and buying a Surge Supply pack lights the **Covenant Supply Beacon**, which sends every other member a free Supply Crate.`,
      keywords: ['covenant', 'alliance', 'guild', 'clan', 'join a', 'found a', 'beacon'] },
    { id: 'down', title: 'The game will not connect',
      answer: `Use \`/status\` here to see whether the game server is up. If it is, check your connection and reopen the game: it reconnects by itself and keeps what you did offline.`,
      keywords: ['offline', 'server down', 'cannot connect', "can't connect", 'not loading', 'unreachable', 'disconnect', 'connection', 'stuck loading', 'lag'] },
    { id: 'report', title: 'Report a player or a bug',
      answer: `In game, tap the ⚑ next to a chat message to report it. Here, post the player's name and what happened (a screenshot helps), or describe the bug with your device and what you were doing. Community rules: ${game}/legal/conduct.html`,
      keywords: ['report', 'cheater', 'cheating', 'hacker', 'bug', 'glitch', 'harass', 'abuse', 'exploit'] },
    { id: 'play', title: 'Where to play',
      answer: `Play in your browser at ${game}. It can be installed from the browser menu (Add to Home Screen). The iOS and Android apps are on their way: watch the announcements.`,
      keywords: ['where to play', 'download', 'app store', 'google play', 'android', 'iphone', 'ios', 'install', 'link to the game', 'how do i play'] },
  ];
}

/** The topic a help-channel message is about, or null when no topic fits clearly. */
export function matchTopic(text: string, list: Topic[]): Topic | null {
  const t = ` ${text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ')} `;
  let best: Topic | null = null, bestScore = 0;
  for (const topic of list) {
    const score = topic.keywords.reduce((n, k) => n + (t.includes(k.includes(' ') ? k : ` ${k}`) ? (k.includes(' ') ? 2 : 1) : 0), 0);
    if (score > bestScore) { best = topic; bestScore = score; }
  }
  // One plain keyword in a long chat line is not enough to interrupt; a question or a phrase match is.
  return bestScore >= 2 || (bestScore === 1 && /\?|\b(how|why|where|can i|help)\b/.test(t)) ? best : null;
}
