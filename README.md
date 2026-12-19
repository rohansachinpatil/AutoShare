# AutoShare

Mobile-first shared auto-rickshaw booking for Pune, with a driver view and a responsive desktop layout.

## Run locally

Install Node.js 24, then run:

```sh
npm install
npm run dev
```

Open the local Vite URL. Ride data is stored in `.data/autoshare.sqlite` and survives server restarts. The API and UI use the same local server.

## Deploy to Vercel

Import this repository into Vercel. The Vite frontend and `/api/dispatch` function are ready to build with Node.js 24.

Add a PostgreSQL connection string as the `DATABASE_URL` environment variable in Vercel. The function creates its tables automatically on the first request. PostgreSQL is needed for ride data to persist across Vercel function instances. Without it, Vercel runs in temporary preview storage.

Location sharing only starts when a driver enables it for an accepted ride. Browsers require a secure connection, which Vercel provides.

## What's included

- Rider booking for one to three shared seats, or a private auto
- A Pune stop picker, route previews, distance and fare estimates
- Driver registration, ride requests, shared route pooling and completion
- Optional live driver location, cash tips, trip history and ride points
- Anonymous browser sessions. Each browser keeps its session on that device
- Local SQLite and Vercel PostgreSQL storage

Fare and time figures are estimates from the included Pune road network. They do not use live traffic or include tolls. Payment is collected in cash. There is no payment gateway, rider login, identity verification, or SMS notification service in this version.

## Verify and build

```sh
npm test
npm run build
npm run preview
```

## API

`GET /api/dispatch` returns rider, driver, and trip state. Use a random UUID as a browser session token in `Authorization: Bearer <uuid>`. `POST /api/dispatch` accepts JSON actions for `profile`, `request`, `cancel`, `tip`, `driver`, `location`, `accept`, `start`, `complete`, and `driverCancel`. The backend validates stops, seats, fares, trip status, GPS coordinates and matching shared routes.

## Map data and art

OpenStreetMap road data is licensed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and attributed in the app. The source extract, update script, route-estimate limits, typefaces and generated image prompts are documented in [docs/ASSETS.md](docs/ASSETS.md).
