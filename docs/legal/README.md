# Legal documents for Abysmal Dominion

Version 2.0, written on 2026-12-09, with the 2.1 update of the same day (Privacy, Community Rules, Terms and this
hub; Purchases is still 2.0). Version 2.0 replaced version 1.0 completely. Every page was written from scratch for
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
- The copies of the pages inside the app bundles (`android/app/src/main/assets/public`, `ios/App/App/public` and
  `dist-app`) are build output and are not in git. They hold version 1.0 until the next app build copies `public/`
  again, so build the apps after these pages are final.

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

## What version 2.1 changed

Written when the game gained Private chat, profile photos and the Covenant charter, and before those reached players.

1. **Privacy.** World chat is now Universe chat. Added: Private chat (who can read it, the 40 kept per commander, the
   copy the other commander keeps after a deletion), profile photos (what is stored, that the server strips the
   file's hidden details, that only your Covenant's members see a photo, that picking a portrait deletes it, how
   long it is kept), photo reports, the camera question on iPhone and iPad, tier titles and Warlord Badges among
   what Covenant members see, and the automatic hiding of a photo after three reports.
2. **Community Rules.** Three chat channels. Section 3 now covers profile photos, with its own anchor
   (`/legal/conduct.html#photos`). Block also stops Private chat. The photo Report button is described.
3. **Terms.** Your Content now includes Private chat, tier titles and profile photos, with the promise that a photo
   is the player's to use and that anyone in it agreed.
4. **Hub page.** The two summaries follow the changes.

The game was changed to match one promise: picking a built-in portrait now deletes an uploaded photo from the save
(`setPortrait` in `src/core/avatar.ts` and `handleAvatarSet` in `server/src/avatar.ts`). Before, the photo stayed
stored. The iPhone app also gained the camera and photo-library permission texts (`ios/App/App/Info.plist`).

## The second check

After the pages were written, every factual sentence was checked a second time, independently, against the game's
code and against the source of Nakama 3.25.0. Forty sentences changed before anything went live. Three worries turned
out to be unfounded: Nakama removes every ranking row when an account is deleted, it keeps purchase rows with the
Player ID cleared, and it replaces the old recovery code when a new one is created.

The pages now quote numbers that live in the code. Change the page when the code changes:

| Page and section | Number | Where it lives |
| --- | --- | --- |
| Purchases 1 | Skin bonuses: +2% troop HP, +3% heat output, +2% research speed | `src/core/actions.ts`, `src/core/economy.ts` |
| Purchases 2 | Value labels: 100 Crystals per US $1, rounded down to 50%, 1000% at most | `src/monetization/valuation.ts` |
| Purchases 4 | Price points, pricing by Magma Core tier, US $4.99 after three unbought offers | `ladderIndex` in `src/monetization/offers.ts` |
| Purchases 4 | Six pop-ups a day, none in the first 20 minutes | `src/monetization/compliance.ts`, `OFFER_GRACE_MS` |
| Purchases 5 | Ghost Veil: 15 minutes before a new one | `VEIL_COOLDOWN_MIN` in `src/core/veil.ts` |
| Purchases 6 | Cargo Manifest: 8% / 50% / 42%, 20% / 80%, tenth roll | `upgradeManifest` in `src/core/ops/freighterEscort.ts` |
| Purchases 6 | Quartermaster: nine lots, markdowns, five refreshes a day | `src/core/dailystock.ts` |
| Community Rules 4 | 200 characters per message | `server/src/social.ts` |
| Community Rules 6 | Raids: five Magma Core levels, six a day; plunder cut from 2.5 times the power; three raids in 72 hours | `src/core/realpvp.ts`, `src/core/warden.ts` |
| Privacy 1 and 6 | 60 play days, 50 chat messages shown, 14 backups | the save, `server/src/social.ts`, `server/backup.sh` |
| Privacy 1 and 6 | Profile photo: 128 × 128 pixels, metadata stripped; 40 Private chat messages kept per commander | `finishCrop` in `src/ui/avatarpick.ts`, `cleanAvatarUpload` in `src/core/avatar.ts`, `DM_KEEP` in `server/src/social.ts` |
| Privacy 3 | Uploaded photos go only to your own Covenant's member list; chat carries portraits only | `publicAvatar` uses in `server/src/social.ts` |
| Privacy 2, Rules 3 and 5, Terms 8 | Three reports from different players hide a photo | `REPORTS_TO_HIDE` in `server/src/avatar.ts` |

## What the pages do not promise, because the game does not do it yet

Each of these was a promise in version 1.0. Add the code first, then put the sentence back.

| Left out | What the game would need |
| --- | --- |
| Hiding paid random items in Belgium and the Netherlands | Something that sets `compliance.region`. Until then, leave those two countries out of the store listings. |
| A US $50 monthly spending cap for minors | An age signal from Apple or Google that sets `compliance.isMinor`. |
| Deleting chat after 90 days | A cleanup job on the server. Today messages stay until the sender's account is deleted. |
| Switching purchases off for one account on request | A per-account flag checked by the purchase handler. |
| A support button inside the game | A Contact Support button in Settings that fills in the Player ID. |

## Gaps in the game that the checks found

The pages describe what the game does today, so each of these is something to fix in the game, not in the pages.
None of them costs a player money yet, because the web version takes no payments. Fix the first group before the
apps go on sale.

**What a buyer is told and the game does not do**

- **Cosmetics that only the buyer sees.** Dome skins, nameplates and the Dome name are never sent to other players.
  The shared map list holds a position, the Commander name and the Covenant tag, and other Domes are drawn with the
  standard picture. The Tidecaller Pack says "Visible in your base, on the Trench Map and on your profile" and the
  Leviathan Bone Dome says "on the world map" (`src/monetization/catalog.ts`). Purchases section 2 now says that
  other players do not see them. Send the equipped skin and nameplate with the Dome, or change the pack text.
- **"800% VALUE" on the Prestige Daily Pack** is typed into the catalog. The game's own formula (`valuePct`) gives
  300% for that pack. Purchases section 2 has a sentence that says the label is a fixed figure. Delete the label
  from the catalog entry, then delete that sentence.
- **"40% OFF" on the Builder Drone intro price** compares US $2.99 with the US $4.99 pack, which also holds 300
  Crystals. Purchases section 2 says so. Add the Crystals to the intro pack, or change the label to "INTRO PRICE"
  and shorten the sentence.
- **Season Relic Pass.** Nothing ends a season (`PASS_DAYS` is never read). The pass is sold once per account and
  never again, and the Shop's "Season ends in" countdown runs out with nothing happening. Purchases section 5 now
  says a season can run longer than the countdown shows.
- **Skin bonuses.** No skin card shows a bonus. Leviathan Bone and Abyssal Ember name theirs in the pack text.
  Magma Core Eclipse gives +2% research speed and says so nowhere. Sovereign Pearl Crown lists +2% march speed in
  `src/data/dome.ts`, and no code applies it. Purchases section 1 lists the three bonuses that work.
- **Guard Fleets** can be posted only on the small computer-run Domes of the player's own map (`sendGuard` in
  `src/core/warden.ts`), never on a real player's Dome. The Community Rules no longer list them as a protection.
  The in-game message still says "Only allied or smaller domes can be guarded".

**Odds**

- **Cargo Manifest rolls.** The screen shows the guarantee but not the chance of each grade. Purchases section 6
  now publishes the chances. The stores want odds shown before the purchase, so show them on the screen too.
- **Relay Beacon packs in the Shop** do not link to the odds, which are published in the Sonar Relay. The odds
  pop-up exists (`ui.modal = { kind: 'odds' }`); no button in the Shop opens it.
- **Quartermaster and Sonar Radar refreshes** cost Crystals and redraw random contents. Purchases section 6
  describes them in words. The game shows no chances for them.

**Fair play and safety**

- **World chat can be reached around the game's checks.** The proxy passes on all of Nakama's built-in client
  interface (`server/Caddyfile`), and the server puts no guard on it (`server/src/main.ts` registers only the
  game's own calls). Nakama lets any signed-in client join a room and post to it, so a modified client could post in
  World chat without the word filter, the rate limit or a mute. Covenant chat is closed to outsiders, because Nakama
  checks membership. This was read from the code and from Nakama's source; it was not tried against the live server.
  The fix is a few before-hooks that refuse the built-in calls the game does not use.
- **Paid rolls can be predicted by a modified client.** The save that the server sends to the device contains the
  random seed, and the Cargo Manifest roll is worked out from the day, the roll count and a counter that the free
  radar refresh changes. Keep the seed on the server, or draw paid rolls from a source only the server has.
- **A recovery code that leaks.** A device restored with a code keeps its own sign-in after the code is replaced,
  and the game has no button to remove a device. Terms section 3 tells the player to write in. Remove the device in
  the Nakama console, in the account's device list.
- **Unblocking a player.** The `unblock` command exists, but no button calls it. The Community Rules say so.
- **Chat reports** keep the reporter's copy of the text. Look the message up by its id before acting on a report.
- **The Player ID is not a secret.** Other players' devices receive it with names, chat messages and raid data. Do
  not accept it alone as proof that someone owns an account.

**Privacy**

- **Deleting an account by email request.** There is no owner tool for it. Deleting the user in the Nakama console
  removes the save, the rankings and the chat messages, but it leaves the Dome on the shared map list, and if the
  player is the only leader of a Covenant, Nakama deletes the whole Covenant with it. The in-game button hands
  leadership on first and clears the map entry.
- **After an in-game deletion** the game reloads and creates a new, empty account on that device at once. Privacy
  section 8 says so. A closing screen that waits for a tap would avoid creating an account nobody asked for.
- **Tailored offers.** A player in the EU or UK may object to them. There is no per-account switch to turn them off.
- **Phone backups.** The Android app allows system backup (`android:allowBackup="true"`), so the device identifier
  and the cached save can come back on a reinstall or on a new phone. That helps players keep their accounts, and
  the pages now mention it. Shut the app's data out of backups if you would rather it did not happen.
- **Server logs** are kept by Docker until the container is recreated, because `server/docker-compose.yml` sets no
  size limit. The Privacy Policy says logs are cleared when they are no longer needed. Add `logging` options
  (`max-size`, `max-file`) to make that automatic.
- **Discord.** The Privacy Policy no longer mentions a bot. The build in `server/discord-bot` is old: it calls
  `ad_public_stats`, which the server does not have, and nothing starts it.

## Promises you keep by hand

No code does these. They are in the pages because the law or the stores expect them.

- Answer privacy requests within 30 days (45 days under some U.S. laws). Delete an account within 30 days when a
  player who cannot open the game asks by email and you are sure the account is theirs.
- Read chat reports (the `reports` collection in the Nakama console) and act on them.
- Before deleting an account or sending out its data on an emailed request, check ownership with more than the
  Player ID, for example a store order number or details of the Dome that only its owner would know.
- Remove a device from an account when its owner reports a leaked recovery code.
- Clear old server logs until Docker is set to do it.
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
- **Discord.** Privacy Policy section 4 says only that a community on another service follows that service's own
  policy. If a bot that shows rankings ever runs there, add a sentence about it.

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
