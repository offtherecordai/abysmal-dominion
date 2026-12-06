# Five long-term systems — product spec

Build and integrate five original long-term progression, social defense and customization systems into *Abysmal Dominion* (no fishing mini-games).

## Global rules

- **Original vocabulary only.** No proper nouns, event names, item names or UI terms borrowed from other mobile 4X/RPG games. The banned words live ROT13-encoded in `tests/banned.ts`, and a test fails if any of them appears in the source.
- **Approved vocabulary:** Magma Core (core facility) · Covenants (player factions) · Ghost Veil (defense shield) · Submarines: Scout, Striker, Sentinel, Rally · Units: Hullguards, Spearheads, Divers, Goliaths · Crystals (premium currency, as the store already uses) · Hydro-Accelerators (time reducers) · Bio-Signatures / Neural Imprints (hero upgrade fragments).
- **Palette and audio:** dark abyssal blue, teal, green and bioluminescent purple; no bright yellow or cartoony colours. Keep the slow, beatless ambient soundscape outside battles.
- **Modules:** `covenantSurge.ts`, `benthicProbes.ts`, `pressureRig.ts`, `trenchDirective.ts`, `pressureVault.ts` (System 5, the Dome Observation Vault), hooked into `dome.ts`, the Trench Map, hero and march formations, and the existing inventory and store currencies.

---

### System 1: Benthic Surge (20-Wave Covenant Cooperative Defense)
Build a scheduled Covenant-wide wave defense event on the Trench Map where teammates reinforce each other's Domes against mutating deep-sea raiders.
1. **Event Activation & Wave Structure:**
   - Covenant Commanders and Officers can schedule or trigger a **20-Wave Benthic Surge** event (45-minute duration, 1 wave launching every 2 minutes).
   - Waves erupt from tectonic fissures on the Trench Map and advance toward every active Covenant member's Dome, with **Apex Mutator Waves** on Waves 7, 14, and 20, plus massive **Leviathan Breach Waves** on Waves 10 and 20 that target the **Covenant Citadel**.
2. **Cooperative Reinforcement Scoring:**
   - Players earn Defense Merits for holding their own Dome, but earn **2x bonus Defense Merits** for dispatching their **Sentinel** or **Rally Submarines** to reinforce allied Covenant members' Domes before waves impact.
   - If a player's Dome is breached twice in a row, waves bypass that Dome so smaller players aren't endlessly wiped, while their submarines can still reinforce stronger teammates.
3. **Rewards:**
   - Award **Personal Containment Caches** and **Covenant Sector Chests** containing Rig Plating, Probe Catalysts, and Mythic Bio-Signatures.

---

### System 2: Benthic Symbionts & Recon Probes (Companion System)
Build an unlockable companion system where players bond with deep-sea organisms and autonomous bio-mechanical drones to deploy alongside their squad marches.
1. **Companion Roster (Starter + Unlockable):**
   - **Voltaic Trench Eel (Rare):** Discharges a bio-electric arc in combat that stuns enemy frontline **Divers** for 2 seconds and boosts **Spearhead** attack cadence by +10%.
   - **Bathymetric Nautilus Drone (Epic):** Expands Trench Map searchlight/radar scan radius by +20% and grants +15% Magma Core Catalyst harvesting yield when activated for 2 hours.
   - **Carapace Mantis Rig (Epic):** Fractures enemy armor on crits, increasing **Goliath** and **Striker Submarine** armor-penetration by +12%.
   - **Abyssal Leviathan Larva (Mythic):** Releases a bioluminescent spore cloud every 12 seconds in combat, restoring 8% max HP to allies and boosting **Hullguard** hull integrity by +15%.
2. **Progression & Deployment:**
   - Players level up companions using **Nutrient Slurry** and advance their mutation tier using **Helix Samples** (earned from Sea Monster hunts and Benthic Surge).
   - Players link 1 active Symbiont/Probe to their primary march or 5-hero squad, plus trigger a 2-hour **Tactical Field Pulse** on a 20-hour cooldown.

---

### System 3: Commander Pressure Rig & Abyssal Lattice Sockets
Build a permanent account-wide exosuit equipment system on the Commander Profile screen that buffs all units and submarines regardless of which heroes are deployed.
1. **6 Pressure Rig Equipment Slots:**
   - **Hadal Rebreather** & **Sonar Optics** (Buffs **Divers** Attack & Defense)
   - **Titanium Mantle** & **Thermal Manifold** (Buffs **Hullguards** Hull HP & Defense)
   - **Vector Thrusters** & **Arc Gauntlets** (Buffs **Spearheads** & **Goliaths** Attack & Armor-Penetration)
2. **Upgrade Tiers & Resonance:**
   - Upgrade pieces through tiered classifications (**Mark I Standard → Mark II Reinforced → Mark III Deep-Tech → Mark IV Hadal-Forged → Mark V Abyssal Sovereign**) using **Rig Plating** and **Fabrication Schematics**.
   - Equipping 3 or 6 pieces at the same classification tier activates a glowing purple/teal **Rig Harmonic Resonance** (e.g., `+8% All Unit Hull HP` and `+5% Submarine Cruise Speed`).
3. **Abyssal Lattice Sockets (3 Sockets per Rig Piece):**
   - Each Pressure Rig piece unlocks up to 3 triangular lattice nodes where players slot **Trench Isotopes** (Refined from Level 1 to Level 10 using **Isotope Slivers**).
   - Provide distinct isotope types: **Crimson Magma Isotopes** (Armor-Penetration), **Cyan Sonar Isotopes** (Defense), and **Violet Abyss Isotopes** (Max Hull HP).

---

### System 4: 5-Day Trench Directive (Rotating Tactical Point-Race)
Build a recurring 5-day server-wide point-accumulation competition that rewards players for timing their upgrades strategically.
1. **5 Rotating Daily Phases (Resets 00:00 UTC):**
   - **Phase 1 — Dome Reinforcement:** Earn Directive Points for Dome module upgrades, Magma Core heat upgrades, and using Construction Hydro-Accelerators.
   - **Phase 2 — Roster & Symbiont Readiness:** Earn Directive Points for spending Hero Bio-Signatures, Combat Manuals, and Symbiont Nutrient Slurry.
   - **Phase 3 — Fleet & Crew Mobilization:** Earn Directive Points for training **Hullguards**, **Spearheads**, **Divers**, and **Goliaths**, and upgrading **Submarines**.
   - **Phase 4 — Deep-Tech & Rig Calibration:** Earn Directive Points for completing Tech Lab research and upgrading Commander Pressure Rig / Trench Isotopes.
   - **Phase 5 — Trench Leviathan Cull:** Earn Directive Points for hunting regenerating **Sea Monsters**, **Trench Krakens**, and clearing Deep Trench stages.
2. **Daily & Cumulative Leaderboards:**
   - Each phase features 3 personal point-threshold supply pods (accessible to F2P players through normal play) plus a **Daily Top-100 Sector Leaderboard**.
   - Track cumulative 5-day total points across both **Individual** and **Covenant** leaderboards for end-of-cycle Mythic Bio-Signature, Pearl/Aether Core, and Portrait Frame rewards.

---

### System 5: Dome Observation Vault & Habitation Rating
Build an expandable side-chamber attached to the player's main Dome interior where players display earned trophies, bioluminescent flora, and monuments that generate passive buffs.
1. **Grid / Slot Placement Canvas:**
   - Render a clean, dark-glass underwater observation cavern with unlockable expansion sectors cleared using **Bore Drills** or **Alloy**.
   - Players place unlocked monuments, bioluminescent coral structures, and defeated sea-monster trophies onto illuminated mounting pads.
2. **Habitation Rating & Passive Buffs:**
   - Every placed item increases the player's **Dome Habitation Rating** and grants a small permanent passive stat bonus (e.g., `+2% Magma Core Output`, `+1.5% Submarine Drydock Repair Speed`, `+2% Hullguard Hull HP`).
   - Include preset milestone trophies tied to real player achievements:
     - **Trench Kraken Cranium** (Unlocked after defeating 25 Trench Krakens)
     - **Sunken Citadel Scale Model** (Unlocked after participating in a Sunken Citadel Conquest)
     - **Bioluminescent Reef Arch** (Unlocked via Depth Milestones / Store)
     - **Magma Vent Spire** (Unlocked at Magma Core Level 15)
   - Allow players to inspect other players' Observation Vault from their profile card and send a daily **"Sonar Pulse / Commendation"** for small mutual resource rewards.

---

### Technical & Persistence Requirements
- Wire all new items, Bio-Signatures, Isotopes, and trophies cleanly into the existing player inventory, Dome HUD drawer, and Store bundles without cluttering the primary Trench Map view.
- Persist all Pressure Rig levels, Lattice sockets, Symbiont stats, Trench Directive daily scores, Observation Vault layouts, and Benthic Surge event timers in state/localStorage and backend sync schemas.
