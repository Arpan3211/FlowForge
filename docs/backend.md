# Backend

The server handles accounts and storage only. The editor and the simulator stay
in the browser. Without `MONGODB_URI` the app runs for guests only.

Stack: Next.js route handlers, the official MongoDB driver, Better Auth, Zod.

## Status

| Step | Content | State |
| --- | --- | --- |
| 1 | Database setup and accounts | Done |
| 2 | Workflow, draft and version APIs, `HttpRepository`, quota, isolation tests | Not started |
| 3 | Run history | Not started |
| 4 | Import, offline handling, account switching | Not started |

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
| Origin checks on our own routes (step 2) | Its checks cover only its routes | to build |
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

## Collections (steps 2 and 3)

| Collection | Holds | Indexes |
| --- | --- | --- |
| `workflows` | `userId`, name, node count, revision, last version number, draft graph | `{userId, updatedAt, _id}` |
| `versions` | `userId`, `workflowId`, number, name, graph | unique `{userId, workflowId, version}` |
| `runs` | status, source, time, size, note, heartbeat | unique `{userId, workflowId, runId}`; `{userId, workflowId, startedAt}` |
| `runLogs` | masked events | unique `{userId, workflowId, runId}` |
| `usage` | bytes and counts per user | `_id` is the user |

Graphs are stored as JSON text: nothing searches inside them, and user-chosen
keys such as `a.b` or `$x` are never read as database syntax.

## API routes (steps 2 and 3)

| Route | Methods |
| --- | --- |
| `/api/auth/*` | Better Auth (built) |
| `/api/workflows` | GET (paged), POST |
| `/api/workflows/:id` | GET, PATCH, DELETE |
| `/api/workflows/:id/raw` | GET |
| `/api/workflows/:id/draft` | PUT with the expected revision |
| `/api/workflows/:id/versions` | GET (paged), POST (publish) |
| `/api/workflows/:id/versions/:n` | GET only |
| `/api/workflows/:id/runs` | GET (paged), DELETE |
| `/api/workflows/:id/runs/:runId` | GET, PUT, PATCH, DELETE |

## Rules

- One wrapper reads the session; every query includes `userId`. Another user's id
  is "not found". A test tries every route as a second user.
- A draft save is one update matching id, user and revision. Publish checks the
  revision, validates with `validateWorkflow` and inserts the version in one
  transaction.
- **Storage quota:** one total per user for drafts, versions and runs. Every
  write adjusts a `usage` document in the same transaction as the data, with the
  limit in the update's filter, so concurrent requests cannot pass it together.
  Also: 100 workflows, 50 versions each, 20 runs per workflow.
- **Delete** removes a workflow, its versions, runs and run logs and returns the
  quota in one transaction. A test makes one part fail and checks that nothing
  was removed.
- **Encryption:** sensitive header values and sample outputs use AES-256-GCM.
  Each value records its key version; `ENCRYPTION_KEYS` lists old and new keys
  so that a key can be rotated.
- The server masks run events again. Requests are capped: 2 MB per graph, 4 MB
  per run (Vercel allows 4.5 MB).
- **Account switch:** cached unsaved drafts are stored under their user's id and
  read or sent only while that user is signed in. Sign-out warns before
  discarding unsaved work.
- **Guests and import:** guests keep IndexedDB. After sign-in, chosen local
  drafts can be copied. The dialog says that versions and run history are not
  imported, and local copies are kept.
- A cloud run is marked interrupted only after its heartbeat stops.

## Environment variables

| Name | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas, or the address printed by `npm run db` |
| `MONGODB_DB` | Database name, default `flowforge` |
| `BETTER_AUTH_SECRET` | At least 32 characters; signs cookies |
| `BETTER_AUTH_URL` | The site's address; https except on localhost |
| `MAX_USERS` | Default 100; 0 closes sign-ups |
| `AUTH_SIGNUPS_PER_HOUR` | Per address, default 5 |
| `ENCRYPTION_KEYS` | From step 2 |
