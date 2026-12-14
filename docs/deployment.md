# Deployment

## Overview

Unidex is two processes: an Express API (`backend`) and a static React build (`frontend/dist`). MySQL is a third service. The API does not serve the frontend. This page is the production path. Local scripts and variable names are in [Setup and configuration](setup-and-configuration.md).

## Purpose and responsibilities

Say which environment variables a host must set, how to create an empty schema, and how to build and start the two apps. It does not change academic rules, and it does not add a process manager, HTTPS terminator, or container file. None of those are in the repository.

## Key files

| Path | Role |
|---|---|
| `backend/.env.example` | Names to copy. No real secrets |
| `backend/.env` | Local values. Gitignored by the root `.gitignore` entry `.env` |
| `backend/src/config/env.js` | Database settings. Development-only fallbacks |
| `backend/src/server.js` | JWT length check, CORS, listen port |
| `backend/src/seed.js` | Demo data. Exits immediately when `NODE_ENV=production` |
| `backend/scripts/migrate.js` | `npm run db:init` |
| `frontend/.env.example` | `VITE_API_URL` |
| `frontend/src/api/axios.js` | API base URL |
| `frontend/README.md` | Short production-build note |

Commands below assume the working directory is `backend` or `frontend`, matching `npm`. `dotenv` reads `backend/.env` from the process working directory. A host that injects variables into the environment does not need the file. `dotenv` does not override a variable that is already set.

## Environment variables

Copy `backend/.env.example` to `backend/.env` for a local file, or set the same names on the host.

| Variable | Production |
|---|---|
| `DB_HOST` | Required, non-empty. Development default `localhost` |
| `DB_USER` | Required, non-empty. Development default `root` |
| `DB_PASSWORD` | Required to be present. An empty value is kept. Development uses an empty password only when the variable is unset |
| `DB_NAME` | Required, non-empty. Letters, numbers, and underscores only. Development default `unidex_db` |
| `JWT_SECRET` | Required in every mode. Production also requires at least 32 characters. The example placeholder meets that length; replace it and do not commit the real value. Access tokens are signed with this secret. Refresh tokens use it too when `JWT_REFRESH_SECRET` is unset |
| `JWT_REFRESH_SECRET` | Optional. When unset or empty, refresh tokens are signed with `JWT_SECRET`. Set it only to use a different secret. A deployment that does not have this variable keeps working |
| `CORS_ORIGINS` | Required, comma-separated browser origins such as `https://unidex.example.com`. This is the site the browser loads, not the API URL. Spaces around commas are trimmed. An empty value in development allows every origin and prints a warning. Production exits when the list is empty. When the list is non-empty the API also allows the Capacitor origins `https://localhost` and `capacitor://localhost` |
| `PORT` | Listen port. `5000` when unset, including in production. Many hosts set this themselves |
| `NODE_ENV` | Set `production` on the public API process |
| `FRONTEND_URL` | Public site origin used in password-reset links, with no path and no trailing slash, for example `https://unidex.example.com`. When it is empty the link is relative. Development may still use a localhost or private-LAN `Origin`. Any other `Origin` is ignored |
| `RESEND_API_KEY` | Resend API key used to email reset links. When it is empty the API still starts and logs a warning. Do not commit the real value |
| `RESEND_FROM` | From address. When it is empty the sender is `Unidex <onboarding@resend.dev>`. That Resend test sender can deliver only to the email address of the Resend account owner |

The frontend has these build-time variables:

| Variable | Production |
|---|---|
| `VITE_API_URL` | Full API prefix, including `/api`, for example `https://api.example.com/api`. Vite inlines it when `npm run build` runs. A production bundle with no value throws `VITE_API_URL is required for a production build.` when the app loads. `npm run dev` falls back to `http://<page-hostname>:5000/api` when this is unset. The Capacitor app does not use this variable |
| `VITE_NATIVE_API_URL` | Optional override for the Android/iOS app only. When unset, the native app calls `https://sis-project-production-8d2536d4.up.railway.app/api`. The website build ignores it |

`CORS_ORIGINS` and `VITE_API_URL` point at different hosts when the site and the API are on different origins. The browser origin goes in `CORS_ORIGINS`. The API origin plus `/api` goes in `VITE_API_URL`.

## Initialize the database

From `backend`, with the database variables set:

```text
npm install
npm run db:init
```

`npm run db:init` creates the database named by `DB_NAME` when it is missing, applies `sql/001_init.sql` when `users` does not exist, and records the step. It does not insert accounts. Details are in [Data model](data-model.md).

Do not run `npm run seed` on a public database. When `NODE_ENV=production` the script prints `Refusing to load demo accounts while NODE_ENV=production.` and exits 1 before any insert. Seed is a one-shot loader for an empty private database. It is not idempotent. A database that already has the university catalog must not be seeded again. See [Seed data](seed-data.md).

There is no public signup. `POST /api/admin/users` requires an admin who already exists. For a first private database:

1. Run `npm run db:init` with `NODE_ENV` unset or not `production`.
2. Run `npm run seed` once on that empty database. Account names are in [Seed data](seed-data.md).
3. Sign in, change the admin password, and delete demo users you do not want. Do this before the API is reachable from the internet.
4. Set `NODE_ENV=production` for the hosted process. Later seed runs exit before writing.

## Build and run

API, from `backend`:

```text
npm install
npm start
```

`npm start` runs `node scripts/migrate.js && node src/server.js`. The migrate step is idempotent: it adds missing columns and applies any new `sql/NNN_*.sql` file that is not in `schema_migrations`. There is no Procfile or railway.toml in this repo, so Railway applies those files only when the service start command is `npm start` (the package default). A start command of `node src/server.js` skips the migration and attendance scans then fail with `SERVER_ERROR` because the new columns are missing. `npm run dev` is nodemon on `src/server.js` only, so local development still runs `npm run db:init` when the schema changes. The process listens on `0.0.0.0:$PORT` (`PORT` defaults to 5000). The log line still says `localhost`.

`ATTENDANCE_ACCURACY_CAP_M` is optional. When set, it overrides the admin GPS accuracy cap. When unset, the cap is the `app_settings` value, or 150. The classroom radius stays 20 m. Attendance radius and the global absence limit also live in `app_settings`.

Face photos are `MEDIUMBLOB` values on `attendance_records`, not files on the container disk. A redeploy does not delete them. There is no Railway volume for this.

Exam reminders and lecture auto-close run inside the API process: a one-minute timer, and the same job when a client polls `GET /api/notifications/summary`. A reminder is created when an exam is between 1 and 2 days away. There is no separate cron service. JSON request bodies are accepted up to 2 MB so a compressed portrait can be posted with a scan.

In production the process exits before it listens when any of these is true:

- `JWT_SECRET` is missing, or shorter than 32 characters
- `CORS_ORIGINS` is empty
- `DB_HOST`, `DB_USER`, or `DB_NAME` is missing or blank
- `DB_PASSWORD` is unset

Frontend, from `frontend`, with `VITE_API_URL` set in the environment that runs the build:

```text
npm install
npm run build
```

On PowerShell, for that one shell:

```text
$env:VITE_API_URL = "https://api.example.com/api"
npm run build
```

Output is `frontend/dist`. The API process does not serve it. From `frontend`, `npm start` runs `node server.mjs`, which serves `dist` on `0.0.0.0:$PORT`, sends the site security headers, and answers 404 for env files, git metadata, keys, and database dumps. The hosted static service should use that start command (`npm start`) instead of `npx serve`. `CONNECT_ORIGINS` is an optional comma-separated list of extra API origins for the Content-Security-Policy `connect-src` directive. The production API origin is already included. A short copy of this build note is in `frontend/README.md`.

## Database backups

The API does not run a database backup. `backend/scripts/backup-drill.js` (`npm run backup:drill` from `backend`) creates a throwaway local database, writes a logical dump, drops the database, restores the dump, checks the row, and deletes the drill database. It exits if `NODE_ENV=production` or if `DB_HOST` is not `localhost` or `127.0.0.1`. It does not print credentials and it does not touch `DB_NAME`.

A daily copy of the hosted MySQL database has to be turned on in the host's backup schedule. This repository does not enable that schedule.

`npm run preview` serves the build locally. It is not the production host.

## Where to host it

The repository has no Docker file, CI config, or process-manager unit. Any host that can run Node, reach MySQL, and serve a static folder is enough.

- **Railway.** Use one service for the API with root directory `backend` and start command `npm start`. Add a MySQL service and copy its host, user, password, and database name into `DB_HOST`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Put the static build on a second service, or any static host, and set `VITE_API_URL` when that frontend is built.
- **Render.** A Web Service can run the API: root directory `backend`, start command `npm start`. Render's managed database is PostgreSQL, and this API uses MySQL (`mysql2`), so point `DB_*` at MySQL elsewhere (Railway, a VPS, or another MySQL host). A Static Site can serve `frontend/dist`. `VITE_API_URL` must be present when Render runs `npm run build`.
- **A VPS.** Install Node and MySQL on the machine. Put the variables in the environment or in `backend/.env`. Run `npm run db:init` once, then keep `npm start` running from `backend`. Serve `frontend/dist` and terminate HTTPS with nginx or Caddy. Put the public site origin in `CORS_ORIGINS`.

After the API is up, `GET /api/health` returns `{ "status": "ok", "app": "Unidex" }`.

## Current status

**Partial.** Production startup refuses a missing database setting, a short `JWT_SECRET`, an empty `CORS_ORIGINS`, and `npm run seed`. The frontend production build requires `VITE_API_URL`. The API and `npm start` on the frontend send security headers. Railway already redirects HTTP to HTTPS. Still absent from this repo: a process manager, and the live website keeps using `npx serve` until that start command is changed. Development CORS stays open until `CORS_ORIGINS` is set. The user token remains in `localStorage`. See [Gaps and technical debt](gaps-and-technical-debt.md).
