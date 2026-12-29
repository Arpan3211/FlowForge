# FlowForge

A visual workflow automation builder whose editor and simulator run in the browser: design a
workflow on a canvas, map data between steps, publish versions, run it and
replay what happened.

> **Execution is simulated.** HTTP, Email and Webhook nodes return mock responses
> that you edit. Nothing is ever sent.

Click **Try the demo** on the first screen to get a customer onboarding workflow
with runs of both its branches, a failed run you can retry, and an automatic
retry.

## What it does

- **Editor:** drag or keyboard-add eight node types, connect them, multi-select,
  copy and paste, undo and redo, auto-layout, autosave.
- **Configuration:** forms generated from each node's definition, with inline
  validation and `{{ … }}` expressions that autocomplete and preview.
- **Publishing:** one validation rule set, immutable versions, restore.
- **Simulation:** branches, retries, timeouts, cancel and forced failures.
- **Monitoring:** live status, inputs, outputs and attempts, run history, and a
  timeline you can scrub.
- **Import and export:** JSON files, or paste the JSON.

Nodes: Manual Trigger, Webhook, HTTP Request, Condition, Transform, Filter,
Delay, Email.

## Architecture

```mermaid
flowchart TD
  subgraph UI["src/features: React UI"]
    editor["Editor and config panel<br/>React Flow, React Hook Form"]
    monitor["Run view<br/>history, replay"]
  end
  store["Editor store (Zustand)<br/>graph, commands, undo"]
  subgraph domain["src/domain: pure TypeScript, unit tested"]
    workflow["Schemas, commands,<br/>validation, layout"]
    expr["Expression interpreter"]
    sim["Simulator engine"]
    log["Run log<br/>events to state, checkpoints"]
  end
  nodes["src/nodes: registry<br/>one folder per node type"]
  repo["Repository interface"]
  db[("IndexedDB (Dexie)")]

  editor --> store --> workflow
  editor --> expr
  editor --> nodes
  sim --> expr
  nodes -. "definitions, through a catalog interface" .-> workflow
  nodes -.-> sim
  sim -- events --> log --> monitor
  store -- autosave, publish --> repo
  log -- run history --> repo
  repo --> db
```

`src/domain/` cannot import React, storage or the node registry, and cannot call
the network; ESLint enforces this.

## Key decisions

- **The domain graph is the source of truth.** React Flow nodes are derived from
  it, reusing unchanged objects, so editing one node re-renders one card.
- **Undo is command based.** Each command returns its inverse; a drag is one step.
- **Types come from Zod schemas,** and the same schema guards writes, reads and
  imports.
- **Adding a node type does not touch the canvas:** a folder in `src/nodes/` and
  two registry lines.
- **No `eval`.** Expressions have their own tokenizer, parser and interpreter,
  with own-property access only and limits on size and depth.
- **A run is an event log.** Live view, history and replay read the same log.
  Events are processed once, so unchanged node state stays the same object.
- **Storage sits behind an interface** with a contract test, so an API could
  replace IndexedDB.
- **Autosave carries a revision** and refuses to overwrite a newer draft.

More detail: [execution rules](docs/execution.md),
[performance](docs/performance.md), [decision log](CLAUDE.md).

## Performance

500 nodes, production build, 8-core laptop with integrated graphics. Indicative
figures; method and ranges are in [docs/performance.md](docs/performance.md).

| Action | Time |
| --- | --- |
| Open the workflow | about 0.5 to 0.6 s |
| Drag, median frame | 17 ms |
| Undo | under 0.1 s |
| Live run, 10 s of simulated waiting | 11 to 13 s |
| Replay, one step | 35 to 60 ms |
| Longest pause, when a run starts | about 0.2 s |

## Accessibility

Everything can be done from the keyboard: add nodes from the palette, select a
card with Enter, press **C** to connect it, move it with the arrows, scrub the
timeline. Status is always a shape and a word, not only a colour. Browser tests
run axe (WCAG 2.1 A and AA) on the main screens in light and dark themes.

This has not been tested with a real screen reader.

## Limits

- **Not secure for real secrets.** Data is stored unencrypted. Masking of
  sensitive values in runs is best-effort.
- No sharing or collaboration. Guest work lives in one browser profile.
- The app cannot be loaded while offline.
- Accounts have no email verification or password reset.
- The editor is designed for desktop screens.
- Run history keeps 20 runs and about 5 MB per workflow.
- Retrying after a reload is refused when the run used masked values.
- Browser tests run in Chrome only.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

```bash
npm run check                  # type check, lint, unit and component tests
npm run build && npm run e2e   # browser tests (needs Google Chrome)
```

## Deploy to Vercel

As it is, the app needs no environment variables: it runs for guests, saving in
the browser. To turn accounts on, add the variables from
[.env.example](.env.example) in Vercel, with a MongoDB Atlas connection string
and `BETTER_AUTH_URL` set to the site's https address. Atlas must accept
connections from any address, since Vercel's change, so use a long random
database password.

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project** and import it.
3. Keep the detected Next.js settings and press **Deploy**.

## Accounts (optional)

With a database configured you can sign in, and workflows, versions and run
history are saved to your account, with offline edits kept until they can be
sent. Guests keep working in the browser. Runs are simulated either way. See [docs/backend.md](docs/backend.md).

```bash
cp .env.example .env.local   # then fill it in
npm run db                   # a local MongoDB, in its own terminal
npm run dev
```
