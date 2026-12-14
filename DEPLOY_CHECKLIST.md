# Abysmal Dominion — deploy checklist (Master Directive build)

The work from the Master Directive sits on the branch `dev/master-directive` of
`offtherecordai/Abysmal_Dominion_2.0`: 42+ commits since the live `main`, 124 files. Nothing is live until you say
**"push it now"**. Follow the steps in order; each one says what you should see.

---

## 0. Before you say "push it now"

- [ ] Look through the review screenshots (the zips sent in chat).
- [ ] Pick a quiet hour (not Sunday 12:00–18:00 UTC, when the Citadel battle runs; not Wednesday evening UTC,
      Hadal War Night). The server restarts once during the update: players are dropped for about 30 seconds.
- [ ] Have SSH access to the Hetzner server ready.

## 1. What Claude does when you say "push it now"

1. Runs the full checks one last time: type checks (game, full, server), the server bundle, all tests, the banned
   word scan.
2. Pushes the branch to `main` of the 2.0 repo (`git push origin dev/master-directive:main`); GitHub CI runs there.
3. Pushes the same commit to `main` of the original repo `offtherecordai/abysmal-dominion`, which Netlify builds
   (one Netlify deploy, so it uses credits once).
4. Tells you when both pushes are done. Then it's your turn on the server.

## 2. On the Hetzner server (you, over SSH)

```sh
cd /opt/new && sh server/backup.sh
```
- [ ] You see `Saved backups/nakama-YYYYMMDD-HHMMSS.sql.gz (…)` with a size well above 4K, and no `required variable … is missing` errors. **Don't continue without a backup.** (The backups live in `/opt/abysmal-dominion/server/backups`.)

```sh
git pull && sh server/update.sh
```
- [ ] It ends with `UPDATE COMPLETE`, and above that a line saying the game server restarted (the server code
      changed, so it must restart).

```sh
docker logs server-nakama-1 --tail 80 2>&1 | grep -iE "module loaded|error|registerMatch"
```
- [ ] You see `Abysmal Dominion module loaded`.
- [ ] No `error` lines mentioning `registerMatch`, `hadal` or `InitModule`. (If you see one, go to step 6.)

### What the update adds on the server (nothing for you to create by hand)

- **New server functions:** `ad_help_list`, `ad_help_all`, `ad_rally_list`, `ad_rally_join`, `ad_cov_reports`,
  `ad_picket_send`, `ad_picket_end`, `ad_hadal_status`, `ad_hadal_queue`, `ad_hadal_view`.
- **New match module:** `hadal` (the Hadal War, a server-run battle; architectural decision AD-4).
- **New storage collections** (created on first use): `covhelp`, `covrally`, `covdoctrine`, `covreports`, `covwar`,
  `covwrath`, `covterritory`, `hadalwar`, `citadelwar`.
- **New leaderboards:** `mg_nav`, `mg_assault`, `mg_wreck` (created at start-up); `bc_<week>` (created the first
  time someone scores in the Black Current).
- Existing saves keep loading: every new field is optional, nothing is reset.

## 3. First look (you, right after the update)

- [ ] Open the game on your phone. It loads, your Dome, resources, heroes and buildings are as before.
- [ ] Events tab: the new tabs are there (Kraken, Current, Hadal War) and the calendar shows Hadal War Night on
      Wednesday.
- [ ] Settings: the Language list shows Deutsch (beta), Español (beta), Português (beta). Switch to Deutsch, look
      around, switch back to English.
- [ ] Magma Core: the Power grid panel shows an overcharge and lets you route it.
- [ ] Art Batch 24: Trench Map biome fields (tap a name for its card), Inspect on the Magma Core shows its painted
      room, Heroes shows the four faction champions and crests, Shop → Skins lists fleet skins, wakes and
      decorations, a hunt shows the squadron's ability effect. A brand-new account plays the 8-panel opening story.

## 4. Live tests with real players

These need **two or more accounts** (two phones, or you plus a friend or tester). Everything below was tested only
against a simulated server, so this is where real problems would show up. Note anything odd with a screenshot.

**Within one Covenant (2 members)**
- [ ] Covenant → Assist: one member asks for help on an upgrade, the other helps; the timer drops.
- [ ] Covenant → Tech: a donation raises the Covenant Doctrine for both members.
- [ ] Covenant → Picket: member A sends 10% of their subs to B's dome; B sees it under "Stationed in your dome";
      A recalls it and gets the subs back.
- [ ] Covenant → Territory (the Warlord): contribute to the reserves from both accounts; once the reserves allow, raise
      the Abyssal Bastion; the other member sees it on their Trench Map after a sync.
- [ ] Warlord page → Permissions: open "Drop and clear Tactical Pins" to tier 2, promote the other member to tier 2;
      they can now drop a pin.
- [ ] A Kraken rally: one member starts it, the other joins from Covenant → War within 5 minutes; both get the
      same battle report.
- [ ] Warlord announcement: pin a message; the other member sees it under the Covenant header and gets a notification.

**Between two Covenants (2 Warlords or officers)**
- [ ] Hadal War: Covenant A registers (Events → Hadal War), then Covenant B registers; the war starts at once for
      both. Enter the battlefield from both phones, send squadrons to nodes, watch the score. A full war is 40
      minutes; at the end both Covenants see the result and members get their rewards.
- [ ] Accords + contested beacons: Covenant A's Warlord marks B Hostile; A sees B's Bastion and Pylons on the map,
      sends a fleet strong enough to burn a Pylon; B gets a notification and an officer repairs it.
- [ ] Battle Of The Abyss (Sunday 12:00–18:00 UTC): both Covenants attack the Sunken Citadel and storm Relay
      Towers; after 18:00 the winner's leader is crowned Lord Abyss for everyone.

**Single player (any account)**
- [ ] Depths → Pilot's Deck: play one run of each skill game; the reward lands; the featured game of the week shows
      ×1.5.
- [ ] Heroes: star a favourite, swap gear between two heroes, set up the Sparring Deck.
- [ ] A battle report opens with the Debrief section.
- [ ] Commander → Fleet: set the Battle stances.
- [ ] Calendar: tap a 🔔 bell to turn one event's reminders off and on again.

## 5. Store products (you, in App Store Connect and Google Play Console)

Create any of these that don't exist yet (full instructions: `docs/store-products-checklist.md`; `npm run store:ids`
prints every id):

| Product ID | Price (USD) |
|---|---|
| `ad_chain_1` | 0.99 |
| `ad_chain_3` | 4.99 |
| `ad_chain_5` | 9.99 |
| `ad_auto_pass` | 4.99 |
| `ad_offer_2_99` | 2.99 |
| `ad_offer_9_99` | 9.99 |

Until they exist, those packs can't be bought on iPhone or Android; everything else works.

## 6. If something goes wrong

- **The game won't load, or the server log shows an error at start-up:** restore the server code and keep everyone's
  progress:
  ```sh
  cd /opt/new && git checkout 4556942 && sh server/update.sh
  ```
  (`4556942` is the commit that was live before this update.) Then tell Claude what the log said. When the fix is
  pushed, go back with `git checkout main && git pull && sh server/update.sh`.
- **Data went wrong** (saves look reset or broken; very unlikely, since no save field was removed): restore the backup
  from step 2:
  ```sh
  cd /opt/abysmal-dominion/server && gunzip -c backups/FILE.sql.gz | docker compose exec -T postgres psql -U postgres -d nakama
  ```
  Use the file name the backup printed. This puts every player back to the moment of the backup.
- **A single feature misbehaves** (for example the Hadal War): leave the update live and report it; it can be fixed
  and pushed on its own.

## 7. After the deploy

- [ ] Tell Claude how the live tests went; anything broken gets fixed first.
- [ ] Still waiting on you: art for the features listed in the roadmap's *Required artwork*, the season pass price
      ($19.99 now, $9.99 suggested), and whether to pay for a chat translation service.
