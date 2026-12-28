# FlowForge

A visual workflow automation builder that runs entirely in the browser.

Runs are **simulated**: HTTP, Email and Webhook nodes return editable mock
responses and never call a real service. Workflows are stored in IndexedDB.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

## Check it

```bash
npm run check                  # type check, lint, unit tests
npm run build && npm run e2e   # browser tests (needs Google Chrome)
```

Architecture notes and decisions are in [CLAUDE.md](CLAUDE.md) until the full
write-up in milestone 8.
