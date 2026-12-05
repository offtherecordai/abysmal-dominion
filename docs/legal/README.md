# Legal documents: what exists and where each one goes

**These are drafts.** They were written to fit how Abysmal Dominion actually works (Crystals, packs, Supply Cards,
the Season Relic Pass, published odds, the minors' spend cap, device accounts, Covenant chat), but they are not legal
advice. Have a lawyer licensed where Tunnelight Holdings LLC is registered review them before the game goes on sale.

## The documents

| File (served from the game's own site) | What it is |
| --- | --- |
| `public/legal/terms.html` → `/legal/terms.html` | Terms of Service and End User Licence Agreement, including Apple's required EULA terms |
| `public/legal/purchases.html` → `/legal/purchases.html` | Purchases, Virtual Items and Refund Policy (packs, odds, passes, refunds, minors) |
| `public/legal/privacy.html` → `/legal/privacy.html` | Privacy Policy (GDPR/UK, US state notice, children) |
| `public/legal/conduct.html` → `/legal/conduct.html` | Community Rules (fair play, names, chat, enforcement, appeals) |
| `public/legal/index.html` → `/legal/index.html` | Hub page linking all four |

## Where they are already wired in

- **Intro screen** (first launch): "By playing you agree to our Terms of Service · …" under the start button.
- **Settings (⚙)**: all four links at the bottom, plus the Player ID a player quotes in a privacy or support request.
- **Abyssal Exchange** (store): refund and no-cash-value notice with all four links under the catalogue.
- `legalLinks()` in `src/ui/views.ts` renders the links; `public/sw.js` leaves `/legal/` alone so the pages are
  always fresh.

## Where you still need to put them (outside the code)

- **App Store Connect → App Information → Privacy Policy URL:** `https://<your domain>/legal/privacy.html` (required).
- **App Store Connect → App Information → License Agreement:** choose a custom EULA and paste the text of
  `terms.html`, or keep Apple's standard EULA and put the Terms link in the app description. The Terms already carry
  Apple's minimum custom-EULA terms (section 15).
- **App Store Connect → App Privacy ("nutrition label"):** declare what section 1 of the Privacy Policy lists:
  Identifiers (device/user ID), Purchases, Usage Data, Diagnostics, User Content (chat, names), Coarse Location
  (region). All "linked to you", none used for tracking.
- **App Review:** games with random paid items must disclose odds before purchase (guideline 3.1.1). The in-game Odds
  modal does that; the Purchases policy section 5 states it.
- **Google Play Console → Policy → App content:** Privacy Policy URL, Data safety form (same categories), and the
  account deletion URL (point it at `/legal/privacy.html#7`, or a dedicated form once you have one).
- **Support URL** on both stores: `/legal/index.html` works until you have a support page.

## Blanks

None left. Filled on 2026-12-05: effective date (December 5, 2026), postal address, the support address (used for
support, legal and privacy requests), New Jersey law, Somerset County courts, AAA consumer arbitration, hosting
providers (Hetzner, Netlify) and retention periods (24 months, 90 days, 7 years).

Open item: the contact address is tunnelightholdings@gmail.com for now. tunnelightholdings.com is registered but has no
mailboxes; once email forwarding for support@tunnelightholdings.com is set up, switch the pages back to it.

Open item: the copyright agent is listed as "Copyright Agent, Tunnelight Holdings LLC". A registered agent for the LLC
(for example Northwest) is not a DMCA agent. To get DMCA safe-harbour protection, register one by name with the US
Copyright Office (dmca.copyright.gov, $6, renew every 3 years) and put that name on the Terms page, section 14.

## Things to settle with your lawyer

1. **Age rating and children.** The documents say 13+. If the store listing or art would attract under-13s, COPPA
   (US) and the UK Children's Code add duties: a neutral age gate, parental consent, no behavioural profiling.
2. **Arbitration and class waiver** (Terms 19): enforceable in most of the US, not against EU/UK consumers. The opt-out
   and small-claims carve-outs are included to keep it fair.
3. **Loot boxes.** Paid random items are hidden for Belgium and the Netherlands in code. Other markets (for example
   China, South Korea, Japan's "kompu gacha" rule, Australia's M rating for paid loot boxes) have their own rules.
4. **EU 14-day withdrawal waiver** (Purchases 6): the law wants the player's express consent at the moment of
   purchase. The stores' purchase sheets usually cover it; confirm for any direct web payments.
5. **Value badges** ("600% VALUE"): must stay computed from real in-game prices (they are, in `valuation.ts`) to
   avoid misleading-pricing claims.
6. **Account deletion.** Apple requires in-app account deletion for apps with account creation. Accounts here are
   created automatically per device; an in-app "Delete my account" button is not built yet and should be added
   before submission.
7. **Privacy Policy accuracy.** It states there is no advertising and no third-party analytics SDK. Update it before
   adding either.
8. **Other contracts you will sign rather than publish:** the Apple Developer Program Licence and Paid Applications
   Agreement (needed before any in-app purchase can go live), Google Play's Developer Distribution Agreement, and
   written work-for-hire / IP assignment agreements with every artist, composer or contractor who made assets.
