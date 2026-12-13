# F1 schedule API

This is the active backend. It is a small Next.js Route Handler service backed by MongoDB Atlas. The frontend uploads a complete season calendar; the API validates and stores it. The ESP32 reads a public device snapshot and keeps alarm timing on the device.

## Run locally

Copy `.env.example` to `.env.local` and set `MONGODB_URI`, `MONGODB_DATABASE`, `ADMIN_API_TOKEN`, and `ADMIN_EMAIL`. Then run:

```powershell
npm install
npm run dev
```

The local API listens on `http://localhost:3001`. `/health` checks MongoDB connectivity.

## Render

Create a Node.js Web Service from the `F1_Session_Alarm_Backend` repository and leave the root directory at `.`. Set build command to `npm install && npm run build` and start command to `npm start`. Set `MONGODB_URI`, `MONGODB_DATABASE=f1clock`, `ADMIN_API_TOKEN`, and `ADMIN_EMAIL` as Render environment variables. Render supplies `PORT`. Add the Render service to Atlas Network Access.

## Routes

- `GET /api/v1/seasons/{year}` returns the calendar.
- `POST /api/v1/admin/seasons/{year}/publish` validates and saves a calendar. It requires a Bearer admin token, `If-Match`, and `Idempotency-Key`.
- `GET /api/v1/seasons/{year}/device-snapshot` returns the next future confirmed/rescheduled session, server time, and local alarm offsets: every hour from 24 hours to 1 hour before start, then 10 minutes and session start.

The device endpoint is read-only and public. The Atlas URI and admin token stay on the server. Do not put either in the frontend bundle or ESP firmware.

## Temporary ESP test data

The published 2027 calendar currently includes the synthetic event in `fixtures/temporary-esp-demo-event.json`, with one test session at `2026-12-14T12:00:00Z`. It is only for checking the device countdown and alarm; it is not an official F1 session. Remove this event and restore the calendar's verification status before using the schedule as real F1 data.