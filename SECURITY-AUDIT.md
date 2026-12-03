# Security audit

Review of the API and frontend on this branch. Line numbers refer to the branch. No secret values are included.

## Fixed in this pull request

| Severity | Finding | Where | What changed |
|---|---|---|---|
| Critical | Demo account passwords, a smoke-test password, and role passwords for the tagged demo were committed and printed by the seed scripts | `backend/src/seed.js`, `backend/src/seedFeatures.js`, `backend/src/demo/prefixes.js`, `docs/README.md`, `docs/seed-data.md` | Generated at seed time into gitignored `backend/.demo-credentials`, or taken from `DEMO_PASSWORD_*`. Docs no longer contain them. History still has them; see `SECURITY-NOTES.md`. |
| High | Demo attendance signing secrets and a fixed transcript HMAC fallback were constants in source | `backend/src/demo/seedDemo.js`, `backend/src/services/features/documents.js` | New seeds use random values. Verification uses `TRANSCRIPT_SECRET` or `JWT_SECRET`. Development without either uses a process-local random value. |
| High | `POST /api/auth/login` had no rate limit. Reset limits were looser per IP | `backend/src/controllers/authController.js`, `backend/src/utils/rateLimit.js` | 10 attempts per 15 minutes per IP and per identifier. `429` with a bilingual message and no remaining-attempt counter. `AUTH_RATE_LIMIT`, `AUTH_RATE_WINDOW_MS`. |
| High | Client IP trusted `X-Forwarded-For` directly, so a caller could pick their own rate-limit key | `backend/src/utils/rateLimit.js`, `backend/src/server.js` | `trust proxy` is 1 in production (Railway's single hop) and off in development. `TRUST_PROXY` overrides it. The limiter uses `req.ip`. |
| Medium | No general API limit and no chat burst limit | `backend/src/server.js`, `backend/src/routes/chat.js` | 300 requests per minute per IP on `/api`. Chat turns are 20 per minute per signed-in user. The daily chat cap stays removed and responses do not include a counter. |
| Medium | Route bodies, params, and queries were checked ad hoc | `backend/src/validation/request.js` | Every declared route has a schema. Unknown keys, bad ids, and oversized strings return `400 VALIDATION_ERROR`. JSON defaults to 512kb, with larger limits only for attendance scan, admissions documents, and coursework files. |
| Medium | No security headers | `backend/src/server.js` | `helmet` with `default-src 'none'`. Cross-origin resource policy stays `cross-origin` so the separate frontend can read JSON. |
| Medium | CORS could be combined with a wildcard, and the open dev policy did not state that credentials are off | `backend/src/server.js` | `credentials: false`. A `*` entry refuses to start. Production still requires an explicit `CORS_ORIGINS` list. |
| Medium | JWT verify did not pin the algorithm, and production accepted any 32+ character secret, including the example placeholder | `backend/src/utils/tokens.js`, `backend/src/middleware/auth.js`, `backend/src/config/secrets.js` | Sign and verify use HS256 only, including QR attendance tokens. Production rejects known placeholders and low-diversity secrets. |
| Low | New password hashes used bcrypt cost 10 | `backend/src/utils/passwords.js` | New hashes use cost 12 (`BCRYPT_ROUNDS` may be 12–15). Existing hashes still verify. |
| Low | Activity log SQL interpolated a number into `LIMIT` | `backend/src/routes/admin.js` | Bound parameter. |
| Low | Demo lookup SQL interpolated a table name | `backend/src/seedFeatures.js` | Allowlist of table names. |
| Low | Search text was dropped into `LIKE` without escaping `%` and `_` | `backend/src/utils/like.js` and the search, catalog, offering, admin, and message routes | Wildcards are escaped. |
| Low | Coursework and admissions uploads accepted any bytes and any declared type | `backend/src/utils/uploads.js` | Allowlist of document and image types, size cap, and filename sanitizing on download. |
| Low | Any authenticated role could download a lecture file | `backend/src/routes/coursework.js` | Students must be enrolled, instructors must own the offering, and only an admin is otherwise allowed. |
| Low | `cross-spawn` 7.0.x under `@capacitor/cli` | `frontend/package-lock.json` | Safe upgrade to 7.1.2 inside the existing range. |

`npm run security:scan` (from `backend/`) fails if the tree matches vendor-key, Google key, private-key, password-literal, or the removed demo-password markers. It prints the rule and the file, not the match.

## Left as-is

| Severity | Finding | Where | Recommended fix |
|---|---|---|---|
| High | Access and refresh tokens are in `localStorage`. Any script on the page origin can read them. There are no cookies, so `httpOnly`, `secure`, and `sameSite` do not apply. | `frontend/src/api/axios.js` around the session storage calls, `frontend/src/api/refreshSession.js` | Move tokens to `httpOnly` cookies only together with a fixed public origin and credentialed CORS. The Capacitor WebView calls the API cross-origin, which is why refresh uses a JSON body. Not changed here. |
| High | The old demo passwords remain in public git history until a rewrite. | commits listed in `SECURITY-NOTES.md` | Rotate live demo accounts, then run the filter-repo or BFG plan in that file. Needs an explicit go-ahead because it rewrites public history. |
| High | `tar` 7.5.24 is pulled in by `@capacitor/cli` and is inside the advisory range `<=8.0.1`. `npm audit fix` did not move it; the CLI pins that major. | `frontend/node_modules/tar` via `@capacitor/cli` | Upgrade Capacitor when a release depends on a patched `tar`. This package is a CLI tool, not the browser bundle. Forcing `tar` 8 would be a breaking change and was not applied. |
| Medium | Minimum password length is 6 characters. | `backend/src/controllers/authController.js` reset and change handlers, `backend/src/routes/admin.js` user create and password replace | Raise the minimum and add a breached-password check. Left unchanged so existing accounts and the current UI copy keep working. |
| Medium | Rate limits live in one process and reset on restart. A second Railway instance would not share counters. | `backend/src/utils/rateLimit.js` | Put the same keys in a shared store if the API is ever scaled past one instance. |
| Medium | The default of 10 login attempts per 15 minutes per IP will also throttle a shared campus NAT. | `AUTH_RATE_LIMIT` | Raise the env value if real users share one address. The default matches the requested strict limit. |
| Medium | Accepting an admissions application returns the new student's plaintext password in the JSON shown to staff. | `backend/src/services/features/admissions.js` `review` | Email or show it once, and do not put it in an API response that may be logged. Behavior kept so the affairs screen still receives it. |
| Medium | With `CORS_ORIGINS` empty and `NODE_ENV` not `production`, any browser origin may call the API. Credentials stay off. | `backend/src/server.js` `corsMiddleware` | Keep this for LAN development only. Production already exits when the list is empty. |
| Medium | `PASSWORD_RESET_RETURN_LINK=true` outside production includes the reset link in the JSON. | `backend/src/controllers/authController.js` | Leave it unset except on a machine you control. Production ignores the flag. |
| Low | `exceljs` depends on `uuid` below 11.1.1 (moderate). The audit's fix is `exceljs` 3.4.0, a downgrade across a major version. | `backend/package.json` | Wait for an exceljs release that depends on a patched `uuid`, or replace the export library. Not force-downgraded. |
| Low | `nodemon` 3.1.12+ depends on `minimatch` versions with a moderate advisory. The published fix is a downgrade to nodemon 3.1.11. | `backend` devDependency | Accept the dev-only advisory, or pin nodemon 3.1.11 deliberately. Not changed, because the suggested fix is not an upgrade. |
| Low | A refresh token is reused until it expires or `token_version` changes. Logout and password changes bump `token_version` for the whole account. | `backend/src/controllers/authController.js` `refresh` | Rotate the refresh token on each use if per-device revocation is needed later. |
| Low | Access tokens minted before the `typ` claim existed are still accepted until they expire. | `backend/src/middleware/auth.js` | Let those tokens age out. New tokens include `typ`. |
| Medium | Development transcript links signed with no `JWT_SECRET` and no `TRANSCRIPT_SECRET` cannot be verified after the process restarts, because the fallback is now random. | `backend/src/services/features/documents.js` | Set `TRANSCRIPT_SECRET` in any environment that must verify old documents. |

## Reviewed and not vulnerable as written

- Login and forgot-password return the same body for an unknown account and a known account. Reset does not say whether the account exists.
- The error handler returns `SERVER_ERROR` and does not send `err.stack`.
- Student grades, transcripts, enrollments, and drops use `req.user.id`. Drop joins `enrollments` on that id (`backend/src/services/registration.js`).
- Instructor grade and attendance routes require `course_offerings.instructor_id` to match the caller.
- Advisor student, warning, and audit routes check `advisor_students` unless the caller is admin. Affairs and admin can open any student billing statement; that is the staff role, not an id swap inside a student session.
- `occupying()` and `codeLimit()` interpolate column names that the code chooses, and user values stay in placeholders. The enrollment `approved=1` filter is a fixed SQL fragment selected after the query value is constrained to `0` or `1`.
- SQL reviewed for string-built queries did not show user input concatenated into the statement. The activity `LIMIT` and the demo table name were the two interpolations and are fixed above.

## Deliberately not done

- Railway variables were not read or changed.
- Git history was not rewritten and nothing was force-pushed.
- The pull request was not merged.
- No command was run against a production database. `npm run test:reset` and `npm run seed` were not run.
- The daily chat message cap was not added back. `master` had already removed it.
