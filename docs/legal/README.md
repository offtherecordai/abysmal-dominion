# Legal documents for Abysmal Dominion

Version 2.0, written on 2026-12-09. It replaces version 1.0 completely. Every page was written from scratch for
Abysmal Dominion only, and each one says so in its opening lines. Nothing in them comes from, or applies to, any
other Tunnelight game.

**These are drafts, not legal advice.** Each sentence was checked against what the game's code does, but a lawyer
licensed in New Jersey should review them before the game goes on sale.

## The documents

| File (served from the game's own site) | What it is |
| --- | --- |
| `public/legal/terms.html` → `/legal/terms.html` | Terms of Service and end user license agreement, with Apple's required terms in section 15 |
| `public/legal/purchases.html` → `/legal/purchases.html` | Purchases and Refunds: packs, special offers, cards and passes, published odds, a new device, refunds, minors |
| `public/legal/privacy.html` → `/legal/privacy.html` | Privacy Policy: what is collected, what players see, recipients, retention, rights, deleting an account |
| `public/legal/conduct.html` → `/legal/conduct.html` | Community Rules: fair play, names, both chat channels, Report and Block, enforcement, appeals |
| `public/legal/index.html` → `/legal/index.html` | Hub page linking all four, with the contact details |

Every section heading has an id, so a link can point straight at it, for example `/legal/privacy.html#delete`.

## Where they are wired in

- **Opening screen:** "By playing you agree to our" followed by the four links.
- **Settings:** the four links at the bottom, with the Player ID a player quotes when writing in.
- **Shop:** the refund and no-cash-value notice, with the four links.
- `legalLinks()` in `src/ui/common.ts` draws the links. `public/sw.js` never caches `/legal/`, so the pages are always
  fresh.

## What version 2.0 fixed

1. **Terms.** Accounts are explained as they really work: a device identifier plus a recovery code (Settings → Account
   recovery). World chat is covered next to Covenant chat. Deleting an account points at the in-game button
   (Settings → Delete account).
2. **Purchases.** The promises the game cannot keep are gone (see the next section). New sections cover special offers
   chosen per player, what happens on a new device, and the Covenant chat line a Surge Supply pack posts.
3. **Privacy.** It lists only what the game collects. Removed: device type, time zone, usage events, region and age
   signals, none of which the game collects. Added: World chat, reports and blocks, the recovery code, combined
   counts, tailored offers, and exactly what account deletion erases and keeps.
4. **Community Rules.** The Report and Block buttons are described, with email as the backup. Both chat channels are
   covered.
5. **All pages.** Version 2.0, effective December 9, 2026. American spelling throughout. No word from the banned
   list appears on any page, including the word that the list bans in every form: the pages say "U.S." and "USA".

## What the pages do not promise, because the game does not do it yet

Each of these was a promise in version 1.0. Add the code first, then put the sentence back.

| Left out | What the game would need |
| --- | --- |
| Hiding paid random items in Belgium and the Netherlands | Something that sets `compliance.region`. Until then, leave those two countries out of the store listings. |
| A US $50 monthly spending cap for minors | An age signal from Apple or Google that sets `compliance.isMinor`. |
| Deleting chat after 90 days | A cleanup job on the server. Today messages stay until the sender's account is deleted. |
| Switching purchases off for one account on request | A per-account flag checked by the purchase handler. |
| A support button inside the game | A Contact Support button in Settings that fills in the Player ID. |

Gaps found while checking the code, which the stores or the law may ask about:

- **Odds at the point of sale.** The odds for Relay Beacons are published in the Sonar Relay, but the Shop does not
  link to them from the Beacon packs. The odds pop-up exists (`ui.modal = { kind: 'odds' }`); no button opens it.
- **Cargo Manifest rolls** (Sunken Freighter Escort) can be paid for with Crystals. The screen shows the guarantee
  but not the chance of each grade.
- **Season Relic Pass.** Nothing ends a season (`PASS_DAYS` is never read), so the pass can be bought once per
  account and never again.
- **Unblocking a player.** The `unblock` command exists, but no button calls it.
- **Tailored offers.** A player in the EU or UK may object to them. There is no per-account switch to turn them off.
- **Deleting an account by email request.** There is no owner tool for it. Deleting the user in the Nakama console
  leaves the Dome on the map list and the ranking rows behind; the in-game button cleans up all of it.

## Promises you keep by hand

No code does these. They are in the pages because the law or the stores expect them.

- Answer privacy requests within 30 days (45 days under some U.S. laws). Delete an account within 30 days when a
  player who cannot open the game asks by email and you are sure the account is theirs.
- Read chat reports (the `reports` collection in the Nakama console) and act on them.
- Never ask a player for their recovery code.
- Give 30 days' notice in the game before shutting it down or retiring a paid feature, where reasonably possible.
- Keep purchase records for seven years, then delete them.
- Run `server/backup.sh` every night with cron, as its first lines describe. The Privacy Policy says deleted data
  leaves the backups in about two weeks, which is true only when that job runs nightly and keeps 14 copies.

## Facts to confirm

- **Server location.** The Privacy Policy says the server is in Hetzner's data center in Finland. That is read from
  the server's address (95.217.x.x, which looks like one of Hetzner's Helsinki ranges). Check it in the Hetzner console
  and correct section 4 if it differs.
- **No second host.** `netlify.toml` exists, but play.abysmaldominion.com is served by Caddy on the game server, so
  the policy names Hetzner only. If a copy of the game is also published through Netlify, add Netlify to section 4.
- **Company details.** Tunnelight Holdings LLC, 971 US Highway 202N, Suite N, Branchburg, NJ 08876. The name and the
  address match the company's operating agreement (checked December 2026). If that address is the registered agent's
  office, post sent there reaches you through the agent's mail handling, so check what the plan forwards and how
  quickly. New Jersey law, courts in Somerset County or the federal court for New Jersey, AAA Consumer Arbitration
  Rules, a 30-day opt-out, a liability cap of six months of purchases or US $50, and a one-year limit for claims
  carry over from version 1.0 and are for the lawyer to confirm.

## Open items

- **Contact address.** All pages use tunnelightholdings@gmail.com. When forwarding for
  support@tunnelightholdings.com works, replace it in one pass:
  `sed -i 's/tunnelightholdings@gmail.com/support@tunnelightholdings.com/g' public/legal/*.html`
  Then change "currently Google (Gmail)" in Privacy Policy section 4 if the mail provider changed.
- **Copyright agent.** Terms section 14 names "Copyright Agent, Tunnelight Holdings LLC". Register a named agent with
  the U.S. Copyright Office (dmca.copyright.gov, $6, renewed every 3 years) and put that name in. Without it there is
  no legal shelter from copyright claims over names and chat that players write. The registered agent of the LLC is
  not this agent.
- **Phone number.** Apple's minimum license terms ask for a phone number as well as an email address in the contact
  section. Add one to Terms section 23 if the company has a business line.
- **Effective date.** The pages say December 9, 2026. If they go live later, change the date on all five pages.
- **Discord.** The Privacy Policy mentions a community bot that shows public rankings. Remove that paragraph if no
  bot is ever run.

## Where the links go outside the code

- **App Store Connect → App Information → Privacy Policy URL:** `https://play.abysmaldominion.com/legal/privacy.html`.
- **App Store Connect → License Agreement:** choose a custom license and paste the text of `terms.html`, or keep
  Apple's standard license and link the Terms in the description. Terms section 15 carries Apple's minimum terms.
- **App Store Connect → App Privacy:** declare Identifiers (user ID), Purchases (purchase history) and User Content
  (gameplay content, plus other user content for names and chat). All are linked to the player; none is used for
  tracking. The game collects no location, contacts, usage analytics or advertising data. Read each label's own
  definition before you tick it.
- **Google Play Console → App content:** the Privacy Policy URL, the Data safety form (the same three categories,
  encrypted in transit, deletion available), and the account deletion URL
  `https://play.abysmaldominion.com/legal/privacy.html#delete`.
- **Support URL** on both stores: `https://play.abysmaldominion.com/legal/index.html`.

## Contracts you sign rather than publish

- **The company's own papers.** The LLC's operating agreement, signed and dated by the owner, with the capital
  contributions exhibit filled in. A bank and the stores' payment profiles may ask for it, and it is part of what
  keeps the company separate from its owner.
- **Owner to company.** Terms section 13 says Tunnelight owns everything in the game. Anything the owner made,
  commissioned or registered personally (code, art, the name, the domains, the server and store accounts) needs a
  signed one-page transfer to Tunnelight Holdings LLC, and the accounts moved into the company's name.
- **Artists, composers and contractors.** Get a signed work-for-hire or copyright transfer agreement from everyone
  who made art, music or code for the game. Terms section 13 says Tunnelight owns everything in the game; these
  agreements are what make that true.
- **Apple Paid Applications Agreement** and **Google Play Developer Distribution Agreement**, each with a payments
  profile and tax forms. Nothing can be sold in either store without them.

## Questions for your lawyer

1. **Age.** The pages say 13 and up, and the game has no age check. If the listing or art would attract younger
   children, U.S. children's privacy law and the UK Children's Code add duties.
2. **Arbitration and the class action waiver** (Terms 19). Usual in the U.S., not enforceable against consumers in the
   EU or UK. New Jersey courts look closely at how clearly a waiver of the right to sue is written.
3. **Paid random items.** Rules differ by country (Belgium, the Netherlands, China, South Korea, Japan, Australia's
   age rating). Decide where to sell Relay Beacons for money.
4. **Tailored offers.** EU consumer law requires telling a buyer when a price was personalized by automated means.
   Purchases section 4 says so in the policy; ask whether a line on the offer itself is needed.
5. **In-game currency in the EU.** Guidance from EU consumer authorities favors showing the real-money cost next to
   prices in Crystals.
6. **The 14-day withdrawal waiver** (Purchases 8). The law wants express consent at the moment of purchase. The stores'
   payment windows usually cover it; confirm before adding any direct web payment.
7. **EU chat moderation rules** (the Digital Services Act) if the game has players in Europe: a contact point, a
   reason given with each mute or closure, and a way to complain.
8. **App-store age-check laws** in Utah, Texas and Louisiana, some of which are being challenged in court.
9. **Moving data from the EU to the U.S.** (Privacy 5). Which safeguard applies when a U.S. company runs a server in
   Finland and works with the data from New Jersey.
10. **Who takes over the company.** A basic one-owner operating agreement can end the company if its owner dies or
    goes bankrupt. The game has paying players and Terms section 10 promises 30 days' notice before a shutdown, so
    ask for a line naming who steps in.
