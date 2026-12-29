# AutoShare — Pune Auto-Ride Matching

AutoShare matches passengers and auto drivers between 24 Pune stops. Drivers can publish a departure with a pickup stand, accept pickup requests, share location during an active trip and record cash fares. Riders can also request a private auto.

**[Open the live AutoShare app](https://autoshare-two.vercel.app)**

## Local preview

Use Node 24.12 or newer within the Node 24 release line. Run these commands in the repository root.

```sh
npm ci
npm run dev
```

Without environment variables, choose **Continue as rider** or **Continue as driver** to try the local preview. The Vite development server stores preview data in `.data/autoshare.sqlite`. The public Vercel API requires Google sign-in. Local preview sessions and Google accounts have separate histories.

To see scheduled autos, use two separate browser profiles. In one, choose **Continue as driver**, enter driver details and go online. Choose **Post a departure**, enter a meeting point and publish. In the other, choose **Continue as rider**, tap **Share an auto** on the suggested Deccan Gymkhana to Pune Station route. Check the available autos and vacant seats, choose a departure and reserve a seat. The driver starts and completes the trip. If no departure is available the app offers an on-demand pickup.

## Daily route

Save Home and Office in Settings. The home screen uses Pune time, weekday or weekend, and completed trips from the last 60 days. Repeated journeys near the current hour can override the default morning and evening directions. Use Edit route to change either stop before choosing a ride.

## Connect Google sign-in and Vercel

1. In [Firebase](https://console.firebase.google.com/), register a Web app. Enable [Google in Authentication → Sign-in method](https://firebase.google.com/docs/auth/web/google-signin) and select the support email. Alternatively, sign in to the Firebase CLI (`npx -y firebase-tools@latest login`), select the project with `npx -y firebase-tools@latest use --add`, adjust `auth.providers.googleSignIn.supportEmail` in [firebase.json](firebase.json) if needed, and run `npx -y firebase-tools@latest deploy --only auth`.
2. Import this repository into Vercel with the Vite preset and Node 24. In Firebase Authentication → Settings → Authorized domains, add the deployed hostname, any custom domain and localhost if using Firebase locally.
3. Copy the web app's projectId, apiKey, authDomain and appId into the matching four `VITE_FIREBASE_*` variables listed in [.env.example](.env.example). Set these for both build and runtime. The web configuration is public. Keep server credentials out of all VITE variables.
4. Set the server variable `DATABASE_URL` to a PostgreSQL connection string with TLS and permissions to create the AutoShare tables and indexes. Use a pooled connection for Vercel; if a provider (such as the Prisma Postgres integration) also sets `DATABASE_URL_POOLED`, the API prefers it automatically. The first API call initializes the schema. Use separate databases for preview and production.
5. Deploy, sign in as a rider and as a driver with real Google accounts, and check a booking on the deployed domain. For local integration, use a gitignored `.env.local` and restart Vite. A production build with no Firebase configuration shows sign-in unavailable.

The API [verifies Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) against Google's public signing keys for the configured project and requires a verified Google identity. It derives each account from the Firebase token's unique `sub` (UID), so separate Google accounts have separate rider, driver, saved-place and history data. Browser preferences are also scoped by account. The chosen role is locked for the session: a rider only ever sees the rider panel and a driver only ever sees the driver panel, even if the other panel's `#` URL is entered. Sign out to switch roles. No service account key is required for this token check and no driver approval list is needed: a driver who signs in with **Continue as driver** registers their name and auto number in the driver panel. Riders sign out in Settings; drivers use **Sign out** in the driver header. For public Google sign-in, the Google Auth Platform audience (OAuth consent screen) must be published, not left in Testing mode with only test users. Driver GPS is optional, needs HTTPS or localhost and expires after 45 seconds without updates.

### Production setup

- Deployment: https://autoshare-two.vercel.app (Vercel project `autoshare`). Pushes to `main` deploy to production.
- Database: the Vercel Prisma Postgres resource `autoshare-db` is connected to Production, Preview and Development. It sets `DATABASE_URL` (direct) and `DATABASE_URL_POOLED`; the API prefers `DATABASE_URL_POOLED`. The first API request creates the tables.
- Google sign-in: Firebase project `autoshare-pune-2026`. Authorized domains include `autoshare-two.vercel.app`, the stable team and git aliases, and `localhost`. Add any new custom domain in Firebase Authentication → Settings → Authorized domains. Publish the app in Google Auth Platform → Audience ("In production"); while it is in Testing mode only listed test users can sign in.
- Drivers: no approval list is required. A driver signs in with **Continue as driver**, registers their name and auto number, posts a departure and goes online from the driver panel. The old `APPROVED_DRIVERS` variable is no longer used and can be removed from Vercel.

## Fares and availability

The capacity is three. The rider route screen shows how many scheduled autos are available on the chosen route and how many seats are vacant. A scheduled auto's shared per-seat fare depends on vacancy at the moment of booking: more vacant seats cost less and fewer vacant seats cost more. With all three seats vacant the fare is the shared base fare; with two vacant it rises by about 15%; with one vacant it rises by about 30%, rounded to the nearest rupee. If the base is ₹32, the per-seat prices are ₹32 (3 vacant), ₹37 (2 vacant) and ₹42 (1 vacant). Everyone on a single reservation gets the same unit price. The API checks the selected total and capacity in one transaction. A price change requires a new confirmation. Existing bookings keep their price. Cancellations restore seats until the deadline.

After booking a seat on a scheduled auto, the rider's waiting screen shows a two-minute countdown (capped by the scheduled departure time), the live seat count and a seat-booked confirmation while other riders fill the auto. When the timer ends or the auto fills, it switches to “Auto leaving now.” The timer closes reservations at the scheduled time. The driver confirms the actual start. The Share arrival action shares trip details and an estimated arrival using the device share sheet or clipboard. It does not share a GPS link.

On-demand shared rides use the base fare (three vacant seats) because no auto has been assigned at booking. Private bookings pay a flat fare for the vehicle. [Pricing](shared/fares.js) uses estimated routes. The rates are sample values for the pilot. Payment and optional tips are in cash. Points track rides only.

## Verification

Run `npm test` and `npm run build`. To exercise PostgreSQL, set `AUTOSHARE_TEST_DATABASE_URL` to a test database with permission to create temporary schemas and a connection that accepts the `search_path` startup parameter; use an unpooled/direct connection (for Prisma Postgres use `DATABASE_URL`, not `DATABASE_URL_POOLED`). The tests default to isolated SQLite. A real Google popup and hosted deployment require the configuration above.

Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. See [assets and map updates](docs/ASSETS.md) for routing limitations, fonts and artwork.
