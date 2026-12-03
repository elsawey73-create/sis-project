# Credentials that must be rotated

This file lists credentials that were committed to the public history of `elsawey73-create/sis-project`. It does not repeat the secret values. `git log -S` was used to find the commits. No `.env` file is in the git index, and history searches for common API-key and private-key markers did not find any.

Anyone who cloned the repository can still read the old values with `git show <commit>`. Rotating the live accounts is required even after this pull request, because this pull request only removes the values from the current tree.

## Rotate these

| What | Where it lived | Commits that introduced or still contained it |
|---|---|---|
| Fixed demo passwords for the base seed accounts (`admin`, `D1001`, `D1002`, `20250001`, `20260001`, `A1001`) | `backend/src/seed.js`, `docs/README.md`, `docs/seed-data.md`, `backend/scripts/smoke.js` | `96549c4bfcc9129e691c3b2a11bad8d00b7657d2` (2026-11-21), `aa0210e4bfbae6546dfc8059e2bbbb434017518d` (2026-11-22), `1a86af691cbf1378a4ce475d1ee9700542637b24` (2026-11-23), `fa413e4e49b15ad834c40c4d4d4e93c887077af8` (2026-12-01), `fa5e7c9e1898e17520418524c419143bf8ca677f` (2026-12-02) |
| Fixed demo passwords for affairs, management, and the extra student account | `backend/src/seedFeatures.js` | `3b3919cbba0f40822cbd8538803ee67be919b0bc` (2026-12-02) |
| Fixed per-role demo passwords for the tagged demo generator, including the `acudemo-admin` admin account | `backend/src/demo/prefixes.js`, used by `backend/src/demo/seedDemo.js` | `bd7a2c520841d647890df1c36de79b3b5960373c` (2026-12-02) |
| A password used only by the API smoke script when it created a throwaway instructor | `backend/scripts/smoke.js` | same history as the base seed passwords |
| Fixed demo attendance signing secrets and a predictable spent-reset preimage | `backend/src/demo/seedDemo.js` | `bd7a2c520841d647890df1c36de79b3b5960373c` |
| A fixed development transcript HMAC fallback | `backend/src/services/features/documents.js` and `backend/src/demo/seedDemo.js` | present on `master` before this branch |
| Unit-test passwords and a development JWT placeholder | `backend/scripts/test-auth-tokens.js`, `backend/scripts/test-password-reset.js`, `backend/scripts/test-qr-attendance.js` | test files on `master` before this branch |

The unit-test JWT placeholder is still in the test files so those tests can sign tokens without a real secret. Production startup now refuses that placeholder. If it was ever copied into Railway or any other host, replace `JWT_SECRET` and `JWT_REFRESH_SECRET` there.

No Groq-style key, Google API key, or PEM private key showed up in `git log -S` across all branches that were fetched.

## What this branch does instead

`npm run seed` and `npm run seed:demo` read `DEMO_PASSWORD_ADMIN`, `DEMO_PASSWORD_INSTRUCTOR`, `DEMO_PASSWORD_ADVISOR`, `DEMO_PASSWORD_AFFAIRS`, `DEMO_PASSWORD_MANAGEMENT`, and `DEMO_PASSWORD_STUDENT`. Missing values are generated and written to `backend/.demo-credentials`. That file is gitignored. The scripts print the path and do not print the passwords.

Accounts already stored in a database keep their old hashes. After this change, set a new password for every demo account that was created from the old literals, or delete those users. Do that in a disposable or staging database. This work did not connect to production.

## History rewrite — do not run until the owner agrees

Rewriting history on a public repository changes every commit SHA, breaks existing clones, and requires a force-push. This pull request does not run the rewrite and does not force-push.

Do the following only after an explicit go-ahead:

1. On a machine that is not the day-to-day checkout, create a replace file outside the repository. Recover each old value locally with `git show <commit from the table above>` and add one line per value:

```text
literal:PASTE_OLD_VALUE_HERE==>REMOVED
```

2. Mirror-clone and rewrite:

```bash
git clone --mirror https://github.com/elsawey73-create/sis-project.git /tmp/sis-project-clean.git
cd /tmp/sis-project-clean.git
git filter-repo --replace-text /ABSOLUTE/PATH/replacements.txt
```

3. Confirm the old values are gone (`git log -S` on each value returns nothing). Then, and only then:

```bash
git push --force --all origin
git push --force --tags origin
```

BFG does the same job from that mirror clone:

```bash
java -jar bfg.jar --replace-text /ABSOLUTE/PATH/replacements.txt
git reflog expire --expire=now --all
git gc --prune=now --aggressive
git push --force --all origin
git push --force --tags origin
```

After a force-push, every collaborator must re-clone. GitHub will still have cached views and forks until those are cleaned up separately. Rotate the live passwords before or at the same time as the rewrite. A rewrite does not change rows already stored in MySQL.
