# AutoShare

AutoShare matches passengers and auto drivers between 24 Pune stops. Drivers can publish a departure with a pickup stand, accept pickup requests, share location during an active trip and record cash fares. Riders can also request a private auto.

## Local preview

Use Node 24.12 or newer within the Node 24 release line. Run these commands in the repository root.

```sh
npm ci
npm run dev
```

Without environment variables, choose **Open local preview**. The Vite development server stores preview data in `.data/autoshare.sqlite`. The public Vercel API requires Google sign-in. Local preview sessions and Google accounts have separate histories.

To see scheduled autos, use two separate browser profiles. In one, open **Driver** (on mobile, the auto icon in the bottom bar), enter driver details and go online. Choose **Post a departure**, enter a meeting point and publish. In the other, tap **Share an auto** on the suggested Deccan Gymkhana to Pune Station route. Choose a departure and reserve a seat. The driver starts and completes the trip. If no departure is available the app offers an on-demand pickup.

## Daily route

Save Home and Office in Settings. The home screen uses Pune time, weekday or weekend, and completed trips from the last 60 days. Repeated journeys near the current hour can override the default morning and evening directions. Use Edit route to change either stop before choosing a ride.

## Connect Google sign-in and Vercel

1. In [Firebase](https://console.firebase.google.com/), register a Web app. Enable [Google in Authentication → Sign-in method](https://firebase.google.com/docs/auth/web/google-signin) and select the support email. Alternatively, sign in to the Firebase CLI (`npx -y firebase-tools@latest login`), select the project with `npx -y firebase-tools@latest use --add`, adjust `auth.providers.googleSignIn.supportEmail` in [firebase.json](firebase.json) if needed, and run `npx -y firebase-tools@latest deploy --only auth`.
2. Import this repository into Vercel with the Vite preset and Node 24. In Firebase Authentication → Settings → Authorized domains, add the deployed hostname, any custom domain and localhost if using Firebase locally.
3. Copy the web app's projectId, apiKey, authDomain and appId into the matching four `VITE_FIREBASE_*` variables listed in [.env.example](.env.example). Set these for both build and runtime. The web configuration is public. Keep server credentials out of all VITE variables.
4. Set the server variable `DATABASE_URL` to a PostgreSQL connection string with TLS and permissions to create the AutoShare tables and indexes. Use a pooled connection for Vercel; if a provider (such as the Prisma Postgres integration) also sets `DATABASE_URL_POOLED`, the API prefers it automatically. The first API call initializes the schema. Use separate databases for preview and production.
5. After a driver signs in, verify their details and copy their UID from Firebase Authentication → Users. Set the server variable `APPROVED_DRIVERS` to a JSON object mapping each approved UID to its registration, for example `{"exampleUID":"MH 12 AB 1234"}`. The driver enters the same plate including spaces. An empty object allows rider access only. Changes to Vercel environment variables require redeployment.
6. Deploy, sign in with a real Google account and check a booking with an approved driver on the deployed domain. For local integration, use a gitignored `.env.local` and restart Vite. A production build with no Firebase configuration shows sign-in unavailable.

The API [verifies Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) against Google's public signing keys for the configured project and requires a verified Google identity. It derives the account from the Firebase UID. No service account key is required for this token check. For public Google sign-in, the Google Auth Platform audience (OAuth consent screen) must be published, not left in Testing mode with only test users. Sign out in Settings. Driver GPS is optional, needs HTTPS or localhost and expires after 45 seconds without updates.

### Production setup

- Deployment: https://autoshare-two.vercel.app (Vercel project `autoshare`). Pushes to `main` deploy to production.
- Database: the Vercel Prisma Postgres resource `autoshare-db` is connected to Production, Preview and Development. It sets `DATABASE_URL` (direct) and `DATABASE_URL_POOLED`; the API prefers `DATABASE_URL_POOLED`. The first API request creates the tables.
- Google sign-in: Firebase project `autoshare-pune-2026`. Authorized domains include `autoshare-two.vercel.app`, the stable team and git aliases, and `localhost`. Add any new custom domain in Firebase Authentication → Settings → Authorized domains. Publish the app in Google Auth Platform → Audience ("In production"); while it is in Testing mode only listed test users can sign in.
- Drivers: `APPROVED_DRIVERS` starts as `{}`, so riders can sign in but nobody can go online as a driver. To approve a driver, ask them to sign in once, copy their UID from Firebase Authentication → Users, and set `APPROVED_DRIVERS` in Vercel to `{"<uid>":"MH 12 AB 1234"}`. The driver must enter that same plate. Redeploy after changing environment variables.

## Fares and availability

The capacity is three. A scheduled auto charges the shared base fare per passenger plus ₹1 for each seat already taken before the booking. If the base is ₹32, three vacant seats cost ₹32 each, two cost ₹33 each and the final seat costs ₹34. Everyone on a single reservation gets the same unit price. The API checks the selected total and capacity in one transaction. A price change requires a new confirmation. Existing bookings keep their price. Cancellations restore seats until the deadline.

The timer closes reservations at the scheduled time. The driver confirms the actual start. The Share arrival action shares trip details and an estimated arrival using the device share sheet or clipboard. It does not share a GPS link.

On-demand shared rides use the base fare because no auto has been assigned at booking. Private bookings pay a flat fare for the vehicle. [Pricing](shared/fares.js) uses estimated routes. The rates are sample values for the pilot. Payment and optional tips are in cash. Points track rides only.

## Verification

Run `npm test` and `npm run build`. To exercise PostgreSQL, set `AUTOSHARE_TEST_DATABASE_URL` to a test database with permission to create temporary schemas and a connection that accepts the `search_path` startup parameter; use an unpooled/direct connection (for Prisma Postgres use `DATABASE_URL`, not `DATABASE_URL_POOLED`). The tests default to isolated SQLite. A real Google popup and hosted deployment require the configuration above.

Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. See [assets and map updates](docs/ASSETS.md) for routing limitations, fonts and artwork.
