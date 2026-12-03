# Unidex documentation

Unidex is a bilingual (Arabic / English) university student-information system. A React client talks to an Express API, which stores data in MySQL.

This folder describes the code that is in the repository today. It does not describe a planned future version. Where a behavior depends on a database object that is not defined in the repository, the page says so.

Roles: student, instructor (the UI calls this role "doctor"), admin, and academic advisor.

## What the system does

- Sign-in by login ID and password. Access tokens last 2 hours. A refresh token lasts 7 days.
- Course catalog with departments, bilingual names, credit hours, a practical flag, and prerequisites.
- Semesters, including one current semester and a registration window.
- Course offerings (sections) with an instructor, a capacity, and weekly meetings.
- Student registration with prerequisite, repeat, capacity, schedule-conflict, and credit-limit checks.
- Instructor grade entry and publish. Students see component scores, a letter, and a printable transcript.
- Cumulative GPA and a per-term credit cap (14, 18, or 21).
- QR attendance. The instructor shows a rotating code. The student opens it on a phone.
- Messages between a student and the instructors of that student's courses, plus in-app notifications.
- Admin screens for departments, courses, semesters, offerings, users, and dashboard counts.

## Predictions and the student chatbot

Predictions are computed when requested. The rules live in `backend/src/services/predictor` and return an expected letter, a confidence, a pass/fail risk, and a graduation estimate from 174 required hours. A later model can replace `ruleBased.js` without changing the routes.

The chatbot is `POST /api/chat` for the signed-in student only. It reads that student's schedule, grades, attendance, and predictions. Set `LLM_PROVIDER=google`, `LLM_MODEL=gemini-2.5-flash`, `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, and `LLM_API_KEY` to call Google Gemini through its OpenAI-compatible endpoint. Do not commit the key. With no key, a local rule answerer is used. There is no daily message limit.

Local check, from `backend/`:

```
npm run db:init
npm run seed
npm run dev
```

From `frontend/`: `npm run dev`. Sign in as `20260001` / `Student@123` to see course predictions (that account is enrolled now) or `20250001` / `Student@123` for graduation progress and the chat button. A doctor (`D1001` / `Doctor@123`) sees at-risk students on a course roster. The chat works with no `LLM_API_KEY`.

## Portals

`backend/sql/011_portals.sql` adds rooms, advisor assignments, academic warnings, assignments, quizzes, lecture files, and chat feedback. Existing enrollments stay approved. A student who has an advisor gets `pending` on a new registration until that advisor approves it. Uploaded files are stored in the database.

Run migrations twice on a database that already has data. The second run should report the portal migration as already recorded and should not change existing rows:

```
npm run db:init
npm run db:init
```

`npm run seed` loads the original demo only when `users` is empty. On a database that already has users it only adds missing portal demo rows: advisor `A1001` if that login is absent, links to demo students `20250001` and `20260001` when those logins exist, and rooms when the rooms table is empty. Sample exams, a quiz, an assignment, and a lecture file are inserted only when every account is one of the demo logins and there are no assignments yet, so a database that also holds other accounts is left without sample coursework.

Local accounts after a fresh seed:

| Role | Login | Password |
|---|---|---|
| Admin | admin | Admin@123 |
| Instructor | D1001 | Doctor@123 |
| Instructor | D1002 | Doctor@123 |
| Advisor | A1001 | Advisor@123 |
| Student | 20250001 | Student@123 |
| Student | 20260001 | Student@123 |

Student checks: home dashboard, study plan, GPA tracker, exam schedule, assignments, and the chat button (next lecture, remaining hours, attendance percentage, what to register). Advisor `A1001` sees assigned students, recommendations, and pending registrations. Doctor `D1001` opens CS101 for the attendance gauge and at-risk list. Admin opens Rooms and assigns a student to an advisor.

The assistant uses `LLM_PROVIDER=google`, `LLM_API_KEY`, `LLM_MODEL=gemini-2.5-flash`, and `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`. With a key, the model chooses tools. Without a key, when Gemini rejects the key (401 or 403), or when the endpoint stays unreachable, the same tools run from the local rules and the badge shows Basic. A transient Gemini error (429, 5xx, or a timeout) still answers from those rules, keeps `engine: "llm"`, and sets `degraded: true`. Each reply is marked `engine: "llm"` or `engine: "rules"`. From `backend/`, `npm run llm:check` calls the configured model once, prints those Gemini settings, and prints the provider error if the call fails. It does not print the key. Registration and reminders wait for an explicit confirm. Instructors and advisors have their own tools, limited to their courses or assigned students. There is no daily message cap.

## How it is put together

```
Browser (React, Vite)
    │  Axios  →  VITE_API_URL, or in `vite` dev  http://<page-host>:5000/api
    ▼
Express 5  (backend/src/server.js)
    ├── JWT middleware
    ├── route modules (catalog, offerings, enrollments, student, instructor, attendance, messages, admin)
    ├── services (registration rules, GPA, notifications)
    └── mysql2 pool  →  database name unidex_db by default
```

There is no root `README`. `backend/sql/001_init.sql` is the schema. `npm run db:init` applies it, then `backend/src/seed.js` inserts demo data.

## Index

| Document | What it covers |
|---|---|
| [Architecture](architecture.md) | Runtime shape, roles, request path, trust boundaries |
| [Directory structure](directory-structure.md) | Every application file and what it is for |
| [Setup and configuration](setup-and-configuration.md) | Scripts, environment variables, how the client finds the API |
| [Deployment](deployment.md) | Production env, database init, build, and where to host |
| [Data model](data-model.md) | Tables and columns inferred from queries. No DDL is in the repo |
| [Backend server](backend-server.md) | Process entry, middleware, error handler |
| [Authentication](authentication.md) | Register, login, `/me`, language, route guards |
| [Catalog](catalog.md) | Departments, courses, prerequisites, semesters, instructor list |
| [Offerings and meetings](offerings.md) | Sections, weekly times, rooms |
| [Registration](registration.md) | Enroll and drop rules |
| [Grades and transcript](grades-and-transcript.md) | Score scales, publish, GPA, credit cap |
| [Attendance](attendance.md) | QR sessions, scan, manual marks, absence warning |
| [Platform features](platform-features.md) | Photos, location, exports, calendar, evaluations, backup |
| [Messaging and notifications](messaging-and-notifications.md) | Threads, contacts, unread counts |
| [Admin](admin.md) | Stats, user creation, password reset |
| [API reference](api-reference.md) | Every HTTP route, who may call it, and the response shape |
| [Error codes](error-codes.md) | JSON `error` codes and where they are produced |
| [Seed data](seed-data.md) | Demo departments, courses, accounts, and grades |
| [API smoke test](api-smoke-test.md) | `backend/scripts/smoke.js` and what it mutates |
| [Frontend shell](frontend-shell.md) | Router, auth context, API client, shared components |
| [Student UI](frontend-student.md) | Home, registration, schedule, grades, transcript, attendance |
| [Instructor UI](frontend-instructor.md) | Course list, roster, grade grid, QR screen |
| [Admin UI](frontend-admin.md) | Dashboard, catalog editor, offerings editor, users |
| [Shared UI](frontend-shared.md) | Catalog browser, messages, notifications |
| [Internationalization](internationalization.md) | Arabic/English strings, direction, stored language |
| [Gaps and technical debt](gaps-and-technical-debt.md) | Missing pieces and risks found in the code |

## Sources

Application source under `backend/src`, `backend/scripts/smoke.js`, `backend/package.json`, `frontend/src`, `frontend/package.json`, `frontend/vite.config.js`, `frontend/index.html`, and the root `.gitignore`. `node_modules` is not part of the application.
