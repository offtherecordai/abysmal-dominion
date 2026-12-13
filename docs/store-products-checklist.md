# Abysmal Dominion — store products checklist

Create these once in **App Store Connect** (In-App Purchases) and **Google Play Console** (Monetize → Products → In-app products).
The **Product ID must match exactly**: the game server checks each receipt against these IDs. Since Dec 2026 every id starts with `ad_`; receipts for the old ids (without `ad_`) are still honoured.

Every pack sells under its own in-game id, and none of the ids uses a retired word. `npm run store:ids` prints
the full list of 37, one per line, ready to copy into the consoles.

Create every product below as:

- **Apple:** Consumable
- **Google:** a one-time in-app product

The game tracks its own purchase limits (one per lifetime, per week and so on), so none of them need to be subscriptions or non-consumables.

## Fixed packs (32)

| Product ID | Price (USD) | Name | Limit in game |
|---|---|---|---|
| `ad_surge_overdrive_kit` | 1.99 | Surge Overdrive Kit | — (lights the Covenant Supply Beacon) |
| `ad_abyssal_fleet_supply` | 4.99 | Abyssal Fleet Supply | — (lights the Covenant Supply Beacon) |
| `ad_first_topup` | 0.99 | First Top-Up: Herald's Awakening | 1 lifetime |
| `ad_deep_sea_pass` | 9.99 | Deep-Sea Pass | 1 lifetime |
| `ad_trench_strike_bundle` | 4.99 | Trench Strike Bundle | 2 per week |
| `ad_builder_drone` | 4.99 | Second Builder Drone · Permanent | 1 lifetime |
| `ad_builder_drone_intro` | 2.99 | Builder Drone · Intro Price | 1 lifetime |
| `ad_march_pack_1` | 4.99 | March Pack I (+1 March Queue) | 1 lifetime |
| `ad_march_pack_2` | 9.99 | March Pack II (+1 March Queue) | 1 lifetime |
| `ad_march_pack_3` | 19.99 | March Pack III (+1 March Queue) | 1 lifetime |
| `ad_supply_card` | 4.99 | Monthly Crystal Card | — |
| `ad_elite_supply_card` | 9.99 | Elite Crystal Card | — |
| `ad_auto_pass` | 4.99 | Auto-Dredge Pass (30 days) | — |
| `ad_chain_1` | 0.99 | Supply Chain · Step 1 | 1 weekly |
| `ad_chain_3` | 4.99 | Supply Chain · Step 3 | 1 weekly |
| `ad_chain_5` | 9.99 | Supply Chain · Step 5 | 1 weekly |
| `ad_abyssal_pass` | 19.99 | Season Relic Pass | 1 per season |
| `ad_gold_keys_5` | 9.99 | Gold Relic Key ×5 | — (random rewards) |
| `ad_gold_keys_30` | 49.99 | Gold Relic Key ×30 | — (random rewards) |
| `ad_signatures_isolde` | 19.99 | Caspian Bio-Signature Chest | 2 per week |
| `ad_accelerator_cache` | 9.99 | Hydro-Accelerator Cache | — |
| `ad_accelerator_vault` | 49.99 | Hydro-Accelerator Vault | — |
| `ad_veil_7d` | 9.99 | Weekly Fortress Pack | 2 per week |
| `ad_veil_30d` | 29.99 | Monthly Sovereign Pack | 1 per week |
| `ad_battery_cells` | 1.99 | Abyssal Power Cells | — |
| `ad_battery_reactor` | 4.99 | Trench Reactor Core | — |
| `ad_crystals_100` | 0.99 | Pouch of Crystals | — |
| `ad_crystals_1200` | 9.99 | Chest of Crystals | — |
| `ad_crystals_6500` | 49.99 | Hoard of Crystals | — |
| `ad_crystals_14000` | 99.99 | Sovereign Treasury | — |
| `ad_prestige_daily_pack` | 0.99 | Prestige Daily Pack | 1 per day |
| `ad_prestige_weekly_pack` | 4.99 | Prestige Weekly Armory | 1 per week |
| `ad_prestige_sovereign` | 99.99 | Sovereign Coffer | 1 per week (random rewards) |
| `ad_skin_leviathan` | 9.99 | Leviathan Bone Dome | 1 lifetime |
| `ad_skin_ember` | 14.99 | Abyssal Ember Dome | 1 lifetime |
| `ad_cosmetic_tidecaller` | 4.99 | Tidecaller Pack | 1 lifetime (looks only: dome skin and profile frame) |

## Personalised offers (5)

The game builds special offers on the fly at seven fixed prices (the five ladder prices, plus $2.99 for the Squad Boost Pack and $9.99 for the bigger Dominion Milestone Pack). Each price needs one product:

| Product ID | Price (USD) |
|---|---|
| `ad_offer_0_99` | 0.99 |
| `ad_offer_2_99` | 2.99 |
| `ad_offer_4_99` | 4.99 |
| `ad_offer_9_99` | 9.99 |
| `ad_offer_19_99` | 19.99 |
| `ad_offer_49_99` | 49.99 |
| `ad_offer_99_99` | 99.99 |

## Worth knowing

- **Random rewards:** `gold_keys_5`, `gold_keys_30` and `prestige_sovereign` give random rewards. Apple and Google require the odds to be shown to players, and some countries restrict paid random rewards. The game already blocks them where its compliance settings say so.
- **Testers:** add your own Apple ID as a **Sandbox tester** (App Store Connect → Users and Access → Sandbox) and your Google account as a **License tester** (Play Console → Settings → License testing). Purchases from those accounts are free, and that is the safe way to test real purchases, including the Covenant Supply Beacon. Buy `surge_overdrive_kit` while two accounts share a covenant, and the other member should get a Supply Crate and a line in covenant chat.
- **Server:** for Apple receipts, the Nakama server also needs your App Store shared secret, and for Google receipts a Google service-account key. These go in the server's settings, not in the game: `docs/native-apps.md`, step 4.
