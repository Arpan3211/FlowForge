# Backend

The server handles accounts and storage only. The editor and the simulator stay
in the browser. Without `MONGODB_URI` the app runs for guests only.

Stack: Next.js route handlers, the official MongoDB driver, Better Auth, Zod.

## Status

| Step | Content | State |
| --- | --- | --- |
| 1 | Database setup and accounts | Done |
| 2 | Workflow, draft and version APIs, `HttpRepository`, quota, encryption, isolation tests | Done |
| 3 | Run history API, run budget, server masking, heartbeat | Done |
| 4 | Screens on the server, import, offline handling, account switching | Done |

## Accounts

### What Better Auth does

- Email and password, hashed with `scrypt`; 12 to 128 characters.
- Sessions in the database, 7 days, renewed daily. No cookie cache, so sign-out
  and revocation take effect at once.
- Signed `HttpOnly`, `SameSite=Lax` cookies, `Secure` when the site is https.
- Origin and Fetch Metadata checks on **its own** routes.
- Rate limits by client address and path, counted atomically in MongoDB.
- The `user`, `session`, `account`, `verification` and `rateLimit` collections.

### What we build

| Need | Why Better Auth does not cover it | Where |
| --- | --- | --- |
| Sign-in limit by email: 10 in 15 minutes | Its keys are address and path only | `server/auth.ts` hook, `server/limits.ts` |
| Cap on the number of accounts (`MAX_USERS`) | No such option | `takePlace` |
| Indexes before the first request | It builds them in the background; early requests could duplicate rows | `ensureIndexes` |
| Removing expired sessions and counters | It does not expire them | TTL indexes |
| Origin checks on our own routes | Its checks cover only its routes | `server/api/workflows-api.ts` |
| Configuration that fails closed | It only requires a secret | `server/config.ts` |

### Things to know

- Session tokens are stored as they are, not hashed. The cookie also carries a
  signature made with `BETTER_AUTH_SECRET`, so a leaked database alone cannot be
  used to sign in. A test checks this.
- Origin checking is off by default under `NODE_ENV=test`; we set it on.
- Signing up with a registered email says so. Hiding that needs email
  verification, which needs an email service.
- The email limit lets someone lock another person out of signing in for up to
  15 minutes by guessing on purpose.
- The client address comes from `x-forwarded-for`. Vercel sets it; behind another
  host, check that the proxy overwrites it, or the address limits can be dodged.
- No email verification and no password reset.
- A sign-up that fails after taking a place keeps it, so the cap can only err
  low. There is no account deletion.

## Collections

| Collection | Holds | Indexes |
| --- | --- | --- |
| `workflows` | `userId`, name, node count, revision, last version number, published revision, draft graph, size | `{userId, _id}` |
| `versions` | `userId`, `workflowId`, number, name, graph | unique `{userId, workflowId, version}` |
| `runs` | status, source, time, size, note, event count, heartbeat | unique `{userId, workflowId, runId}` |
| `runLogs` | masked events | unique `{userId, workflowId, runId}` |
| `deletedRuns` | ids of deleted runs, for a day | unique `{userId, workflowId, runId}`; TTL |
| `usage` | workflow and version bytes per user | `_id` is the user |
| `runUsage` | run history bytes per user | `_id` is the user |

Graphs are stored as JSON text: nothing searches inside them, and user-chosen
keys such as `a.b` or `$x` are never read as database syntax.

## API routes

| Route | Methods |
| --- | --- |
| `/api/auth/*` | Better Auth (built) |
| `/api/workflows` | GET (paged), POST |
| `/api/workflows/:id` | GET, PATCH, DELETE |
| `/api/workflows/:id/raw` | GET |
| `/api/workflows/:id/draft` | PUT with the expected revision |
| `/api/workflows/:id/publish` | POST with the expected revision |
| `/api/workflows/:id/versions` | GET (paged) |
| `/api/workflows/:id/versions/:n` | GET only |
| `/api/workflows/:id/runs` | GET (at most 20, so not paged), DELETE |
| `/api/workflows/:id/runs/:runId` | GET, PUT (safe to repeat), PATCH, DELETE |
| `/api/workflows/:id/runs/:runId/heartbeat` | POST |

## Rules

- One wrapper reads the session; every query includes `userId`. Another user's id
  is "not found", and their list of versions is empty, as for an id that never
  existed. Tests try every route signed out and as a second user.
- **Cross-site requests:** anything but GET needs a trusted `Origin`, the
  `X-FlowForge` header and, with a body, a JSON content type.
- 300 writes a minute per user, and separately 300 run writes, so that a busy
  run cannot use up what saving needs. A body over 2.1 MB is refused while being read.
- A revision can be published once. Publishing it again is "already published",
  so that of two concurrent publishes exactly one makes a version. The browser
  stores follow the same rule.
- A draft save is one update matching id, user and revision. Publish checks the
  revision, validates with `validateWorkflow` and inserts the version in one
  transaction.
- **Storage quota** (`USER_QUOTA_BYTES`, 5 MB): one total per user for drafts and versions. Every
  write adjusts a `usage` document in the same transaction as the data, with the
  limit in the update's filter, so concurrent requests cannot pass it together.
  Also: 100 workflows, 50 versions each.
- **Delete** removes a workflow, its versions, runs and run logs and returns the
  quota in one transaction. A test makes one part fail and checks that nothing
  was removed.
- **Encryption:** sensitive header values and sample outputs use AES-256-GCM,
  with the owner's id authenticated. Each value records its key version;
  `ENCRYPTION_KEYS` lists old and new keys so that a key can be rotated. Secrets
  typed anywhere else, such as a URL or a body, are not encrypted.
- Lists are paged: 50 workflows, or 20 versions and about 3 MB.
## Run history

- **Its own budget** (`USER_RUN_QUOTA_BYTES`, 2 MB per user), in its own usage
  record. Runs can never stop a save or a publish, and do not contend with them.
  The oldest runs are removed to make room, across all of the user's workflows,
  and beyond 20 in one workflow. A running one, and the one being saved, are
  never removed; a run that cannot fit is reported as not kept.
- **Atlas limits:** at most 5 MB of workflows and 2 MB of runs for each of 50
  accounts is 350 MB of the free tier's 512 MB.
- **Masked again on the server** (`maskEvents`): by field name at any depth, by
  what flows into sensitive headers, and every copy. Sample output is dropped.
  Logs are masked, not encrypted, and an unnamed secret cannot be recognised.
- **Repeat uploads:** a run is one record under its id, charged for its present
  size. An older upload, one for a finished run, or one for a deleted run
  changes nothing.
- **Interrupted:** a running run sends a heartbeat every 10 seconds, apart from
  its log. After 150 seconds of silence (browsers slow hidden tabs to about a
  minute) reads mark it interrupted. A later heartbeat or a longer log makes it
  running again; a final result always replaces it.
- A failed save does not affect the run. The run view says it is not saved and
  offers to retry; this works with browser storage today.

## In the screens

- **Where work goes:** signed in, the HTTP API; as a guest, IndexedDB. The list
  and the editor always say which.
- **A tab belongs to one account** (`features/account/binding.ts`). Every request
  names that account, and the server refuses it if the cookie is now someone
  else's (`account_changed`), so a tab left open cannot write into another
  account. The screens are keyed by account and remounted on a switch; the
  in-memory clipboard and unmasked run values are dropped.
- **Unsent edits** are kept in IndexedDB under the user's id, one per open
  editor, until the server confirms them (`data/account/`). They are read and
  sent only for that user. Closed tabs' edits are sent when the list or the
  workflow is next opened, and only if the draft has not moved; otherwise the
  list offers to keep them as a copy or discard them. They are not encrypted.
- **Offline:** an open editor keeps editing, and resends on reconnect or every 5
  seconds. There is no service worker, so the app cannot be loaded offline.
- **Conflicts** are never overwritten: keep as a copy, download, or discard. A
  save whose answer was lost is recognised by its identical content.
- **Session expiry** asks to sign in over the screen, which stays. Signing out
  takes every tab of that account home, and warns if edits are unsent.
- **Import** copies chosen local drafts. Each carries its local id as an import
  key, unique per user, so repeating it makes no duplicates. Failures are listed
  by workflow. Versions and runs are not imported; local copies stay.
- **Run uploads:** an unchanged log is not sent again. Partial uploads of a run
  in progress are limited to about 10 KB a second; the first and final ones are
  always sent. Computed for a 500-node, 5-minute run (226 KB log): 61 uploads
  and 10.3 MB without the limit, 18 and 3.0 MB with it.

## Hosting notes

- Atlas must allow the host's addresses. On Vercel they change, so allow
  `0.0.0.0/0`. A refusal shows as `SSL alert number 80`.
- A database client whose first connection fails stays closed, so the server
  replaces it on the next request (`authProvider`).

## Environment variables

| Name | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas, or the address printed by `npm run db` |
| `MONGODB_DB` | Database name, default `flowforge` |
| `BETTER_AUTH_SECRET` | At least 32 characters; signs cookies |
| `BETTER_AUTH_URL` | The site's address; https except on localhost |
| `MAX_USERS` | Default 50; 0 closes sign-ups |
| `AUTH_SIGNUPS_PER_HOUR` | Per address, default 5 |
| `ENCRYPTION_KEYS` | `id:base64` of 32 bytes, newest first |
| `USER_QUOTA_BYTES` | Default 5,000,000 |
| `USER_RUN_QUOTA_BYTES` | Default 2,000,000 |
