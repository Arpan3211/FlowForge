# FlowForge

Visual workflow automation builder. A portfolio project to show senior-level
frontend skill: effort goes into the editor, UX, performance, accessibility and
code quality.

@AGENTS.md

## Scope

- The editor and simulator run in the browser. A thin backend (accounts and
  storage only, `docs/backend.md`) was approved after milestone 8, replacing
  "frontend only". No queues and no server-side execution.
- Guests save to IndexedDB. Everything goes through the repository interface, so
  an API implementation can replace it.
- Execution is simulated in the browser. HTTP, Email and Webhook nodes return
  editable mock responses and never call real services. The UI must say so.

Stack: Next.js App Router, strict TypeScript, React Flow (@xyflow/react),
Zustand, Zod, React Hook Form, Dexie, Tailwind, shadcn/ui, dagre, CodeMirror,
Vitest, React Testing Library, Playwright.

Nodes: Manual Trigger, Webhook, HTTP Request, Condition, Transform, Filter,
Delay, Email. Each is defined once in the node registry (schema, defaults,
ports, form fields, simulator). Adding a node type must not require editing the
canvas.

## Milestones

1. Setup, data types, workflow list (create, rename, duplicate, delete, search,
   JSON import and export). **Done.**
2. Editor: palette drag, connect, block invalid links and cycles, multi-select,
   copy and paste, command-based undo and redo, auto-layout, autosave, keyboard
   shortcuts. **Done.**
3. Config panel: forms generated from the registry, conditional fields, inline
   validation, renaming nodes. **Done.**
4. Data mapping: drag an earlier node's output field into an input, expression
   autocomplete, live preview. Never `eval` or `new Function`. **Done.**
5. Validation and publishing: exactly one trigger, clear errors on nodes, draft
   vs read-only published versions, version history. **Done.**
6. Simulator, separate from the UI: branches, skipped nodes, delays, forced
   failures, retry, cancel, timeout. **Done.**
7. Monitoring: live node status, input/output/error viewer, execution history,
   scrubbable replay timeline. **Done.**
8. Polish: smooth with 500 nodes (measure before and after), keyboard
   accessibility, loading, empty and error states, README with architecture
   notes, demo "customer onboarding" workflow. **Done.**

One Playwright test must cover build, publish, run and inspect.

## How to work

- One milestone at a time. After each: type check, lint, tests, commit, explain
  how to try it, then wait for the go-ahead.
- Explain important design decisions briefly; they get defended in interviews.
- Record new rules and decisions in this file.

## Code rules

- Domain logic (validation, expressions, simulator) is pure TypeScript in
  `src/domain/` with unit tests. ESLint blocks UI and storage imports there.
- No `any`. Small, focused components.
- Narrow Zustand selectors and memoized nodes.

## Commands

- `npm run dev`
- `npm run check`: type check, lint, unit tests
- `npm run db`: a local MongoDB on port 27018, for `.env.local`
- `npm run build && npm run e2e`: browser tests against the production build.
  Locally they use the installed Google Chrome.

## Layout

- `examples/` workflows to import; a test runs each one
- `src/app/` routes only
- `src/domain/` pure TypeScript
- `src/nodes/` node definitions and registry
- `src/data/` repository interface, Dexie and in-memory implementations
- `src/server/` server only; lint keeps client code from importing it
- `src/features/` UI by feature
- `src/components/` shared UI
- `src/components/ui/` shadcn

## Decisions

Data and storage

- Domain types are inferred from Zod schemas, so types and runtime checks cannot
  drift.
- Graphs hold `nodes` and `edges` as records keyed by id, not React Flow arrays.
- The graph schema enforces structure (ids, unique keys, existing endpoints, no
  cycles). A node's `config` may be invalid in a draft.
- Read the relevant docs in `node_modules/next/dist/docs/` before Next.js work.
- Summaries and drafts are separate tables, so listing never loads graphs.
- `saveDraft` takes the expected revision and refuses stale writes.
- Writes and reads use the same structural schema, so a store never holds a
  graph that `get()` cannot read. Incomplete node config is allowed.
- Node config may nest at most 32 levels; the check is iterative.
- A damaged record never breaks the app: `list()` flags it, and the workflow page
  offers a raw download (`getRaw`) and delete.
- `repository.contract.test.ts` must pass for every repository implementation.
- Imported files and stored graphs are validated before use. Exports carry a
  format name and schema version.

Editor

- The domain graph is the source of truth. An adapter builds React Flow nodes,
  reusing unchanged objects; each node reads its own data from the store by id.
- Commands are plain data; `applyCommand` returns the new graph and the inverse.
  A drag is one undo step, as are repeated arrow-key moves of one selection.
  History is capped at 100.
- Duplicate connections (same source, port and target) and loops are refused by
  the editor and by the graph schema, so also on save and import.
- Import and paste also reject unknown node types and ports, via a `NodeCatalog`
  passed into the domain.
- To add a node type: a folder in `src/nodes/` with `definition.ts` and `ui.ts`,
  one line in `registry.ts` and one in `ui-registry.ts` (the compiler insists).
- Autosave is debounced with one write in flight. A revision conflict stops it.
- Copy and paste use native clipboard events, so no permission is needed, and
  clipboard text is validated like an imported file.
- `onlyRenderVisibleElements` is off; see `docs/performance.md`.

Plan changes (requested before milestone 3)

1. **Built.** Domain code gets node types only through the pure `NodeCatalog`
   interface. Labels, icons and form layout live in each node's `ui.ts`. ESLint
   blocks `src/domain/` from importing the registry or any UI, and blocks node
   definitions from importing UI.
2. **Built.** Failure semantics, in
   `docs/execution.md`.
3. **Built.** Join input is keyed by source node `key`, in
   `docs/execution.md`.
4. **Built.** A `nodeCancelled` event, in `docs/execution.md`.
5. **Built.** Replay keeps unchanged node state referentially equal and resumes
   from checkpoints, in `docs/execution.md`.
6. **Built.** Sensitive headers are stripped from JSON export, clipboard
   text and raw downloads, and masked in the editor. Run events are masked by
   the engine. Storage is not encrypted, and the
   UI says so next to the headers field.

Config panel

- The form is generated from `fields` in each node's `ui.ts`; no node type has
  its own form code. Zod schemas in `definition.ts` give the inline errors.
- React Hook Form holds the form; each change is written to the graph. Undo
  resets the form. Each direction ignores its own echo.
- An invalid config is saved in the draft. A blank name or invalid timeout and
  retry values are not written, because the graph could not be saved.
- Consecutive edits of one value are one undo step (`singleChangePath`).
- Values containing `{{` skip format checks until expressions exist.
- The panel collapses to a rail; the choice is kept in `localStorage`.

Data mapping

- Suggestions and previews read **sample data**, never a run. Each node type has
  a `sample` function; a node's optional `sampleOutput` overrides it. Only
  upstream nodes are in scope. The UI labels this as sample data.
- The milestone 6 simulator must use the mock settings, not `sampleOutput`.
- Expressions: `src/domain/expressions/`. Own tokenizer, parser and interpreter;
  own properties only, blocked prototype names, listed functions, limits on
  length, nesting and count. Syntax: `{{ nodes.<key>.path }}`, `{{ item.path }}`
  in filters. A field that is one expression keeps the value's type.
- References use a node's `key`, never its name. New keys avoid any key still
  referenced, so a new node never silently takes over a deleted one. Paste
  rewrites references among the pasted nodes.
- Reference problems never block saving. Deleted and not-upstream references
  block publishing; might-be-skipped is only a warning.
- Accepting a suggestion that ends a path also writes `}}`, unless something
  already closes it or a bracket is open.
- A field takes expressions when its `ui.ts` entry says `expression: true`.
- Expression fields are CodeMirror; Tab moves focus. Secret header values stay
  plain inputs, so hiding and showing does not replace the element, and their
  preview is hidden while masked.
- Keyboard insertion: the data list inserts into the last focused field.
- Export, copy and both download paths say when they leave headers out.
- Chrome drops the copy event after a password box was used, so Ctrl+C and
  Ctrl+X clear an empty selection first (`use-shortcuts.ts`).

Validation and publishing

- `validateWorkflow` in `src/domain/workflow/validation.ts` is the only rule
  set, used while editing and by publish. Node types tell it what to check
  through `configSchema`, `defaults`, `literalKeys` (never evaluated) and
  `inactiveKeys` (irrelevant under the current settings).
- Errors block publishing: no or several triggers, unknown type, invalid
  setting, reference to a missing or not-upstream node (even inside `default`).
  Warnings do not: might be skipped, not reachable from the trigger.
- Publish refuses while something on screen is not in the graph (blank name,
  bad policy, invalid sample JSON), waits for pending writes, and then the
  repository publishes the stored draft only if its revision still matches.
- Versions are immutable: the repository has no way to change one. They are
  deleted with their workflow.
- Sample output is never published or copied to the clipboard, and is exported
  only if the user ticks the unchecked option. Restoring keeps the draft's
  samples. The raw download of a damaged workflow is recovery, so it keeps them.
- Restore is an undoable command, saved by autosave. It asks first when no
  version holds the current draft.

Simulator

- `runWorkflow` in `src/domain/simulator/engine.ts` takes a validated graph, a
  clock and an `AbortSignal`, and only emits events. Rules: `docs/execution.md`.
- Each node's `simulate` lives in its `definition.ts`. Lint forbids `fetch`,
  sockets and `navigator` in `src/domain/` and `src/nodes/`.
- Secrets are masked in the engine (`redact.ts`, `taint.ts`), not by viewers.

Monitoring

- Live view, history and replay share one run log (`run-log.ts`). A view store
  holds the state at the replay position; each card selects only its own node.
- Events reach the screen at most every 100 ms; once a frame kept compositing
  busy at 500 nodes (`docs/performance.md`).
- Long live lists are virtualized (`components/virtual-list.tsx`), with arrow
  keys to reach every row.
- The run view is a mode of the editor page on the run's snapshot graph. Editor
  shortcuts and clipboard are off there.
- Run history is part of the repository interface and its contract test.
  Unmasked values for retry stay in memory (`use-run.ts`).
- Status is shown with an icon and a word, never colour alone. The timeline is a
  native range input with `aria-valuetext`.
- Performance specs turn tracing off, which otherwise dominates the timings.

Polish

- Connecting by keyboard is a section of the settings panel (`C` focuses it).
  Edges are not tab stops. `connectableTargets` lists what may be chosen.
- "Try the demo" loads `examples/customer-onboarding.json` and records three runs
  with an instant clock (`features/demo/`). Run records may carry a `note`.
- Interrupted runs are marked when the app opens and when history is read. The
  status is read again after the lock check, so a finished run is kept.
- `e2e/accessibility.spec.ts` runs axe on the main screens in both themes.
- CI (`.github/workflows/ci.yml`) runs type check, lint, tests and build, not the
  browser tests.

Backend

- Better Auth for accounts; what it lacks is listed in `docs/backend.md`.
- Every auth request goes through `auth.handle`, which waits for the indexes.
- Server configuration fails closed, and error messages never print values.
- Test MongoDB is `mongodb-memory-server`; its version is pinned in
  `package.json` because newer builds do not run on Ubuntu 20.04.
- Never commit secrets; `.env.example` holds names only.
- Workflow requests go through `server/api/workflows-api.ts`, which checks the
  session, origin and write rate. The store is built for one user id.
- Every write and its quota change share a transaction
  (`server/repository/mongo-repository.ts`).
- `data/store-contract.ts` holds the suites every store passes, HTTP included:
  workflows and run history.
- Runs have their own 2 MB budget and usage record, apart from the 5 MB for
  workflows and versions. Run writes have their own rate limit.
- The server masks run logs again before storing (`domain/simulator/mask-events.ts`).
- A server store decides "interrupted" from heartbeats (`decidesInterrupted`);
  browser stores use the tab's lock.
- A draft revision is published at most once, in every implementation.
- Signed in, screens use `AccountRepository` (HTTP plus an outbox); guests use
  Dexie. Always show where the work is saved.
- A tab is bound to one account; requests carry `x-flowforge-user` and the
  server refuses a mismatch. Never show or send one user's data under another,
  and drop in-memory secrets on a switch.
- Unsent edits are never sent over a newer draft.

General

- Editor is desktop-first. Light and dark themes follow the system. Manual
  Trigger and Webhook both count as the single trigger.

Tooling

- npm. TypeScript 6.0 and ESLint 9, because the Next.js lint plugins do not yet
  support TypeScript 7 or ESLint 10.
- If Vitest reports a missing Rolldown native binding after adding a package,
  delete `node_modules` and `package-lock.json` and run `npm install`.
- After changing packages, run `npm ci` on a clean clone: `npm install` has
  written lock files here that `npm ci` rejects.
