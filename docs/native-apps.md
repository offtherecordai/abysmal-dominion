# Abysmal Dominion on the App Store and Google Play

The game ships as two apps built with [Capacitor](https://capacitorjs.com): the same game as the website, packed
inside an iOS app (`ios/`) and an Android app (`android/`). Both talk to the live server at
`play.abysmaldominion.com`, so web and app players share one world and one account system.

What is already done in this repository:

- The iOS and Android projects, app icons and launch screens. Android app id: **`com.tunnelightholdings.abysmaldominion`** (Tunnelight Holdings LLC). The iOS project still uses `com.tunnelight.abysmaldominion` until you choose its bundle id.
- Real purchases: App Store (StoreKit) and Google Play Billing through `cordova-plugin-purchase`
  (`src/monetization/native-payments.ts`). Prices show in the player's own currency. The server checks every
  receipt with Apple or Google before it delivers anything, and a purchase interrupted by a crash or a lost
  connection is delivered the next time the app opens.
- **Delete account** in Settings, which both stores require: it removes the dome, rankings, save and account, and
  hands Covenant leadership on.
- Inside the apps the website-only parts are hidden: "Install app", browser notifications and the offline service worker.

What needs you, in order. Steps 1 to 3 can start today; review usually takes a few days.

> The Android app id `com.tunnelightholdings.abysmaldominion` becomes permanent the moment you create the app in Play Console.
> If you want a different one, change `appId` in `capacitor.config.json` **before** step 3 and tell Claude to
> regenerate the projects.

---

## 1. Developer accounts

| Store | Where | Cost | Notes |
|---|---|---|---|
| Apple | developer.apple.com → Enroll | $99 / year | Enroll as an **organization** (Tunnelight Holdings LLC) so the store shows the company, not your name. Needs a D-U-N-S number (free, takes a few days). |
| Google | play.google.com/console | $25 once | Choose an **organization** account. New personal accounts must run a 12-tester, 14-day closed test before going public; organization accounts skip that. |

Both stores also need the **paid apps / payments agreement** signed and bank and tax details filled in before any
purchase works, including test purchases.

## 2. Computers and tools

- **iOS needs a Mac** with the current **Xcode** from the Mac App Store. There is no way around this: Apple only
  builds and uploads iOS apps from a Mac. A rented cloud Mac (MacinCloud, AWS EC2 Mac) also works.
- **Android** builds on Mac, Windows or Linux with **Android Studio**.
- Both need **Node.js 24** or newer (nodejs.org) and **git**.

Then, on that computer:

```sh
git clone https://github.com/offtherecordai/abysmal-dominion.git
cd abysmal-dominion
npm ci
npm run app:build      # builds the game, copies it into both apps (run again after every game update)
npm run app:ios        # opens Xcode       (Mac only)
npm run app:android    # opens Android Studio
```

## 3. Create the apps in the stores

**App Store Connect** (appstoreconnect.apple.com) → Apps → **+** → New App:
name *Abysmal Dominion*, bundle id `com.tunnelight.abysmaldominion` (register it first under Certificates,
Identifiers & Profiles → Identifiers, with **In-App Purchase** ticked), SKU `abysmal-dominion`.

**Play Console** → Create app: name *Abysmal Dominion*, game, free (the app is free; it sells in-app items).

Then create the 34 in-app products from **`docs/store-products-checklist.md`** in both. The ids must match
exactly. Google only lets you add products after the first build has been uploaded (step 5), so do Apple's now
and Google's after step 5.

## 4. Server keys (so the server can check receipts)

First make sure this change is live on the server (the usual `cd /opt/new && git pull && sh server/update.sh`).
That first update copies the new server settings into place and recreates the game server once (a few seconds
offline); the old copies are kept as `docker-compose.yml.bak` and `start.sh.bak`.

**Apple: App-Specific Shared Secret**
App Store Connect → your app → App Information → *App-Specific Shared Secret* → Manage → Generate. Then on the
server (Hetzner console):

```sh
cd /opt/abysmal-dominion/server
nano .env                      # add or fill in the line:  APPLE_SHARED_SECRET=the-secret
docker compose --profile prod up -d
```

**Google: service account**
1. Google Cloud console (console.cloud.google.com), using the project linked to your Play Console: APIs & Services →
   enable **Google Play Android Developer API**.
2. IAM & Admin → Service Accounts → Create (name `iap-check`) → Keys → Add key → JSON. A file downloads.
3. Play Console → Users and permissions → Invite new users → the service account's email → app permission
   **View financial data** (and *Manage orders*).
4. Put the file on the server as `/opt/abysmal-dominion/server/secrets/google-play-key.json` (for example
   `nano` that path and paste the file's contents), then `docker restart server-nakama-1`.

Until each key is there, purchases on that platform are refused and nothing is delivered, so nobody can get
items for free. The website is unaffected.

## 5. Build, sign and upload

**iOS (Xcode)**: select the *App* target → Signing & Capabilities → Team = your company, tick *Automatically
manage signing*, and add the **In-App Purchase** capability. Set the version under General. Then
Product → Archive → Distribute App → App Store Connect. The build appears in TestFlight after processing.

**Android (Android Studio)**: Build → Generate Signed App Bundle → Android App Bundle → create a new
**upload key** and keep the `.jks` file and its passwords somewhere safe (with Play App Signing, Google can
reset a lost upload key, but it takes days). Upload the `.aab` to Play Console → Testing → Internal testing.
Raise `versionCode` in `android/app/build.gradle` for every new upload.

## 6. Test real purchases for free

- **Apple**: App Store Connect → Users and Access → Sandbox → add a tester (a new email address). On the iPhone,
  Settings → App Store → Sandbox Account. Install through TestFlight and buy: no money is taken.
- **Google**: Play Console → Settings → License testing → add your Google account. Install from the internal
  testing link and buy: purchases show as test orders and are free.

The Covenant Supply Beacon test: two test accounts in one Covenant, buy **Surge Overdrive Kit** on one, and the
other gets a Covenant Supply Crate and a line in Covenant chat.

## 7. Store listings and review

Both stores ask for the same set: screenshots (phone, and iPad for iOS), a description, the privacy policy URL
`https://play.abysmaldominion.com/legal/privacy.html`, a support URL or email, the age rating questionnaire, and
the privacy / data-safety form. For that form the game collects: a device-generated account id, gameplay data,
purchase history, chat messages (Universe, Covenant and Private chat) and, only if the player uploads one, a profile
photo; nothing is used for tracking or advertising, and nothing is sold.

On Google Play's **Data safety** form that means:

| Google's category | Collected | Why | Shared with other companies |
|---|---|---|---|
| App activity → In-app messages | Yes (chat, including Private chat) | App functionality | No |
| App activity → Other user-generated content | Yes (names, Covenant tier titles, Tactical Pin labels) | App functionality | No |
| Photos and videos → Photos | Yes, optional (a profile photo the player uploads) | App functionality | No |
| App activity → App interactions | Yes (the saved game, the days played in the last 60) | App functionality, analytics (combined daily counts only) | No |
| Financial info → Purchase history | Yes | App functionality, fraud prevention | No (the store itself handles payment) |
| Device or other IDs | Yes (the device-generated account id) | App functionality | No |

Also answer: data is encrypted in transit (HTTPS), and players can ask for deletion (Settings → Delete account,
or the email address in the privacy policy). Players can see other players' messages and Covenant members can see a
profile photo, so on Apple's form mark user content as collected and linked to the player, and on both stores say
the app has user-generated content with reporting and blocking.

Things reviewers check in a game like this, already handled in the game:

- Odds for random items are published (Gold Relic Keys, Sovereign Coffer) and those items are hidden where the
  compliance settings say so.
- Account deletion is in Settings.
- Prices come from the store, in the player's currency.

Still yours to do: the legal pages in `public/legal/` are drafts and need a lawyer's review (`docs/legal/README.md`).

---

## Updating the apps later

Game changes go live on the website with the usual `server/update.sh`. The apps carry their own copy of the game,
so after a release: `npm run app:build`, raise the version (Xcode → General; `versionCode` / `versionName` in
`android/app/build.gradle`), and upload a new build to both stores.

Keep server changes backward compatible: players do not all update their apps on the same day.

## Known limits

- **Not yet built on a real device.** The projects are generated by Capacitor 9. The purchase code is tested
  against a stand-in for the store plugin (`tests/native-payments.test.ts`) and in a browser run of the app bundle;
  the server side (start script with both store keys, receipt refusal, account deletion) was run on a real
  Nakama 3.25 with PostgreSQL. But the iOS app can only be compiled on a Mac, and the Android SDK could not be
  downloaded where this was made. Expect the first build to need small fixes.
- **Apple's older purchase system.** The game server (Nakama 3.25) checks Apple receipts with Apple's
  `verifyReceipt` service, so the app uses StoreKit 1. Apple has deprecated both in favour of StoreKit 2, but
  they still work. Moving later means a newer Nakama (or Apple's App Store Server API) plus the Capacitor build of
  the purchase plugin.
- **Personalised offers after a crash.** Offers sell as one product per price. If the app is killed between payment
  and delivery of an offer and its details are lost, the payment cannot be matched to the offer: Google refunds it
  automatically after three days; on Apple it stays pending.


## Live launch setup (Phase 5)

### 1. Native plugins (once, on the computer that builds the app)

The game already calls these if the app was built with them; without them the features quietly switch off.

```
npm install @capacitor/app @capacitor/push-notifications @capacitor/local-notifications
npx cap sync android
```

- `@capacitor/app`: the hardware **Back** button (closes the top pop-up or drawer, steps back to the Dome, double-tap exits).
- `@capacitor/push-notifications`: Incoming Hostile Fleet and Covenant Rally pushes from the game server.
- `@capacitor/local-notifications`: building / Naval Academy complete, Oxygen (O₂) full, Kraken Hunt and Citadel reminders, fired by the phone.

### 2. Firebase (push)

1. console.firebase.google.com → Add project (or use the Play Console's Google Cloud project) → Add app → Android, package `com.tunnelightholdings.abysmaldominion`.
2. Download `google-services.json` into `android/app/`.
3. Project settings → Service accounts → Generate new private key. On the server, put it in `server/.env` as one base64 line:
   `FCM_SERVICE_ACCOUNT_B64=$(base64 -w0 service-account.json)`

### 3. Stripe (card payments in the web game)

1. dashboard.stripe.com → Developers → API keys → the secret key. In `server/.env`: `STRIPE_SECRET_KEY=sk_live_…` and `SITE_URL=https://<your game address>`.
2. Developers → Webhooks → Add endpoint: `https://<server>/v2/rpc/ad_stripe_webhook?http_key=<NAKAMA_HTTP_KEY>&unwrap`, event `checkout.session.completed`.
   The server reads every paid session back from Stripe before it delivers, and pays each session out once.

### 4. Store products

Every product id now starts with `ad_` (for example `ad_march_pack_1`, `ad_abyssal_pass`). `npm run store:ids` prints the list.
Receipts for products created under the old ids are still honoured, so nothing already sold breaks.

### 5. Release build (.aab) for Play Console

1. Android Studio → Build → Generate Signed Bundle / APK → Android App Bundle, with your upload key (keep the keystore safe; Play App Signing holds the real key).
2. Raise `versionCode` in `android/app/build.gradle` for every upload.
3. Play Console → Testing → Closed testing → upload the `.aab`.
