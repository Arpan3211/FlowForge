import { MongoClient, type Db } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HttpWorkflowRepository } from "@/data/http/http-repository";
import {
  QuotaExceededError,
  RevisionConflictError,
  type RepositoryOptions,
} from "@/data/repository";
import {
  describeRunHistory,
  describeWorkflowStore,
  run,
  tickingClock,
  type Harness,
} from "@/data/store-contract";
import { HEARTBEAT_STALE_MS } from "@/domain/simulator/history";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { WorkflowGraph } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { createAuth } from "../auth";
import { readServerConfig } from "../config";
import { createCipherBox } from "../crypto";
import { MongoWorkflowRepository } from "../repository/mongo-repository";
import { createWorkflowsApi, MAX_BODY_BYTES, WRITES_PER_MINUTE } from "./workflows-api";

const ORIGIN = "https://app.example.test";
const KEY = (id: string, byte: number) => `${id}:${Buffer.alloc(32, byte).toString("base64")}`;

let server: MongoMemoryReplSet;
let client: MongoClient;
let databases = 0;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = new MongoClient(server.getUri());
}, 180_000);

afterAll(async () => {
  await client.close();
  await server.stop();
});

interface Sent {
  body?: unknown;
  headers?: Record<string, string | undefined>;
}

/** A server with its own database, and a way to make signed-in users. */
async function setup(env: Record<string, string> = {}, options: RepositoryOptions = tickingClock()) {
  const config = readServerConfig({
    MONGODB_URI: server.getUri(),
    MONGODB_DB: `api${++databases}`,
    BETTER_AUTH_SECRET: "test-only-secret-of-enough-length-000",
    BETTER_AUTH_URL: ORIGIN,
    ENCRYPTION_KEYS: KEY("v1", 1),
    AUTH_SIGNUPS_PER_HOUR: "100",
    ...env,
  })!;
  const auth = createAuth(config, client);
  const api = createWorkflowsApi(auth, options);
  const db = client.db(config.MONGODB_DB);

  async function user(email: string) {
    const response = await auth.handle(
      new Request(`${ORIGIN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ email, name: email, password: "a long test password" }),
      }),
    );
    const cookie = response.headers.getSetCookie()[0]!.split(";")[0]!;
    const { user } = (await response.json()) as { user: { id: string } };

    const call = (method: string, path: string, { body, headers = {} }: Sent = {}) => {
      const all = {
        cookie,
        origin: ORIGIN,
        "x-flowforge": "1",
        ...(body !== undefined && { "content-type": "application/json" }),
        ...headers,
      };
      return api(
        new Request(`${ORIGIN}/api/workflows${path}`, {
          method,
          headers: Object.entries(all).filter((h): h is [string, string] => h[1] !== undefined),
          body: typeof body === "string" || body === undefined ? body : JSON.stringify(body),
        }),
      );
    };
    /** The real client, carrying this user's cookie as a browser would. */
    const repository = new HttpWorkflowRepository({
      baseUrl: ORIGIN,
      fetch: (input, init) =>
        api(
          new Request(input, {
            ...init,
            headers: { ...(init?.headers as Record<string, string>), cookie, origin: ORIGIN },
          }),
        ),
    });
    const send = (method: string, path: string, body: ReadableStream) =>
      api(
        new Request(`${ORIGIN}/api/workflows${path}`, {
          method,
          headers: { cookie, origin: ORIGIN, "x-flowforge": "1", "content-type": "application/json" },
          body,
          duplex: "half",
        } as RequestInit),
      );
    return { id: user.id, call, send, repository };
  }

  return { config, db, api, user };
}

const usageOf = (db: Db, userId: string) =>
  db.collection<{ _id: string; bytes: number; workflows: number }>("usage").findOne({
    _id: userId,
  });

/** A server clock that tests can move forward. */
function movableClock() {
  const tick = tickingClock().now!;
  let ahead = 0;
  return {
    now: () => new Date(tick().getTime() + ahead),
    pass: (ms = HEARTBEAT_STALE_MS + 60_000) => {
      ahead += ms;
    },
  };
}

/** What the usage record should say, counted from what is really stored. */
async function storedBytes(db: Db, userId: string) {
  let total = 0;
  for (const name of ["workflows", "versions"]) {
    for (const doc of await db.collection(name).find({ userId }).toArray()) {
      total += doc.bytes as number;
    }
  }
  return total;
}

/** A valid graph whose nodes carry `size` characters of padding. */
function graphOfSize(size: number): WorkflowGraph {
  const graph = graphOf(["a"]);
  const node = Object.values(graph.nodes)[0]!;
  node.type = "manual_trigger";
  node.config = { note: "x".repeat(size) };
  return graph;
}

const fulfilled = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((result) => result.status === "fulfilled").length;

async function harness(): Promise<Harness<HttpWorkflowRepository>> {
  const clock = movableClock();
  const { db, user } = await setup({}, clock);
  const owner = await user("owner@example.com");
  const workflows = db.collection<{ _id: string }>("workflows");
  return {
    repository: owner.repository,
    passTime: async () => clock.pass(),
    corruptDraft: async (id, { revision, graph }) => {
      await workflows.updateOne({ _id: id }, { $set: { revision, graph: JSON.stringify(graph) } });
    },
    corruptSummary: async (id, patch) => {
      await workflows.updateOne({ _id: id }, { $set: patch });
    },
  };
}

describeWorkflowStore("http", harness);
describeRunHistory("http", harness);

/** A run as a client would upload it. */
const upload = (status = "succeeded") => {
  const { source, startedAt, events } = run("w", "r", 1, status);
  return { source, status, startedAt, events };
};

/** Every route, with the body it expects. */
const routes = (id: string): [string, string, unknown?][] => [
  ["GET", ""],
  ["POST", "", { name: "New" }],
  ["GET", `/${id}`],
  ["PATCH", `/${id}`, { name: "Taken over" }],
  ["DELETE", `/${id}`],
  ["GET", `/${id}/raw`],
  ["PUT", `/${id}/draft`, { revision: 1, graph: graphOf([]) }],
  ["POST", `/${id}/publish`, { revision: 1 }],
  ["GET", `/${id}/versions`],
  ["GET", `/${id}/versions/1`],
  ["GET", `/${id}/runs`],
  ["GET", `/${id}/runs/mine`],
  ["PUT", `/${id}/runs/mine`, upload("failed")],
  ["PUT", `/${id}/runs/another`, upload()],
  ["PATCH", `/${id}/runs/mine`, { status: "interrupted" }],
  ["POST", `/${id}/runs/mine/heartbeat`],
  ["DELETE", `/${id}/runs/mine`],
  ["DELETE", `/${id}/runs`],
];

async function ownedWorkflow() {
  const world = await setup();
  const owner = await world.user("owner@example.com");
  const { summary } = await owner.repository.create({ name: "Private", graph: graphOfSize(1) });
  await owner.repository.publish(summary.id, 1);
  await owner.repository.saveRun(run(summary.id, "mine", 1, "running"));
  const snapshot = async () => ({
    runs: await world.db.collection("runs").find({ userId: owner.id }).toArray(),
    logs: await world.db.collection("runLogs").find({ userId: owner.id }).toArray(),
    workflows: await world.db.collection("workflows").find({ userId: owner.id }).toArray(),
    versions: await world.db.collection("versions").find({ userId: owner.id }).toArray(),
  });
  return { ...world, owner, id: summary.id, snapshot };
}

describe("who may call the workflow API", () => {
  it("refuses every route when signed out", async () => {
    const { owner, id, snapshot } = await ownedWorkflow();
    const before = await snapshot();

    for (const [method, path, body] of routes(id)) {
      for (const cookie of [undefined, "__Secure-better-auth.session_token=made-up"]) {
        const response = await owner.call(method, path, { body, headers: { cookie } });
        expect([method, path, response.status]).toEqual([method, path, 401]);
        expect(await response.text()).not.toContain("Private");
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it("refuses a session that was signed out", async () => {
    const { db, owner } = await ownedWorkflow();
    await db.collection("session").deleteMany({});
    expect((await owner.call("GET", "")).status).toBe(401);
  });

  it("shows a second user nothing and lets them change nothing", async () => {
    const { user, id, snapshot, db } = await ownedWorkflow();
    const other = await user("other@example.com");
    const before = await snapshot();

    for (const [method, path, body] of routes(id)) {
      if (path === "") continue;
      const response = await other.call(method, path, { body });
      const text = await response.text();
      expect(text).not.toContain("Private");
      // A list of versions is simply empty, as for an id that never existed.
      if (method === "GET" && path.endsWith("/runs")) expect(JSON.parse(text)).toEqual([]);
      else if (path.endsWith("/versions")) expect(JSON.parse(text)).toEqual({ items: [], next: null });
      else expect([method, path, response.status]).toEqual([method, path, 404]);
    }
    expect(await other.repository.list()).toEqual([]);
    expect(await snapshot()).toEqual(before);
    expect(await usageOf(db, other.id)).toMatchObject({ bytes: 0, workflows: 0 });
  });

  it("refuses a change that another site could have sent", async () => {
    const { owner, id, snapshot } = await ownedWorkflow();
    const before = await snapshot();
    const forged: Record<string, string | undefined>[] = [
      { origin: undefined },
      { origin: "https://evil.example" },
      { origin: "null" },
      { "x-flowforge": undefined },
      { "content-type": "text/plain" },
    ];

    for (const headers of forged) {
      for (const [method, path, body] of routes(id)) {
        if (method === "GET") continue;
        // Without a body there is no content type to get wrong.
        if (headers["content-type"] && body === undefined) continue;
        const response = await owner.call(method, path, { body, headers });
        expect([headers, method, path, response.status]).toEqual([headers, method, path, 403]);
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it("limits how fast one user may write", async () => {
    const { owner, user } = await ownedWorkflow();
    const other = await user("other@example.com");
    const statuses: number[] = [];
    for (let i = 0; i <= WRITES_PER_MINUTE; i += 50) {
      const batch = Array.from({ length: 50 }, () => owner.call("POST", "", { body: {} }));
      statuses.push(...(await Promise.all(batch)).map((response) => response.status));
    }

    expect(statuses).toContain(429);
    expect((await other.call("POST", "", { body: { name: "Fine" } })).status).toBe(200);
  });

  it("refuses a body over the limit and one that is not JSON", async () => {
    const { owner, id } = await ownedWorkflow();
    const huge = JSON.stringify({ name: "x".repeat(MAX_BODY_BYTES) });

    expect((await owner.call("PATCH", `/${id}`, { body: huge })).status).toBe(413);
    expect((await owner.call("PATCH", `/${id}`, { body: "{oops" })).status).toBe(400);
    expect((await owner.call("PATCH", `/${id}`, { body: { name: "A", userId: "x" } })).status).toBe(
      400,
    );
  });

  it("validates on the server before publishing", async () => {
    const { owner } = await ownedWorkflow();
    const { summary } = await owner.repository.create({ name: "No trigger", graph: graphOf(["a"]) });

    await expect(owner.repository.publish(summary.id, 1)).rejects.toThrow("validation error");
    expect(await owner.repository.listVersions(summary.id)).toEqual([]);
  });
});

describe("concurrent writes", () => {
  it("lets exactly one of many saves and publishes on a revision through", async () => {
    const { db, owner, id } = await ownedWorkflow();
    await owner.repository.saveDraft(id, 1, graphOfSize(2));

    const publishes = await Promise.allSettled(
      Array.from({ length: 5 }, () => owner.repository.publish(id, 2)),
    );
    const saves = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) => owner.repository.saveDraft(id, 2, graphOfSize(i))),
    );

    expect(fulfilled(publishes)).toBe(1);
    expect(fulfilled(saves)).toBe(1);
    for (const result of saves) {
      if (result.status === "rejected") expect(result.reason).toBeInstanceOf(RevisionConflictError);
    }
    expect(await usageOf(db, owner.id)).toMatchObject({ bytes: await storedBytes(db, owner.id) });
  });

  it("never exceeds the quota, however many writes arrive at once", async () => {
    const { db, user } = await setup({ USER_QUOTA_BYTES: "20000" });
    const owner = await user("owner@example.com");

    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        owner.repository.create({ name: `Big ${i}`, graph: graphOfSize(4000) }),
      ),
    );

    const usage = (await usageOf(db, owner.id))!;
    expect(fulfilled(results)).toBe(4);
    expect(usage).toMatchObject({ workflows: 4, bytes: await storedBytes(db, owner.id) });
    expect(usage.bytes).toBeLessThanOrEqual(20_000);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toBeInstanceOf(QuotaExceededError);
    }
  });

  it("counts growing drafts and versions, and gives space back", async () => {
    const { db, user } = await setup({ USER_QUOTA_BYTES: "20000" });
    const owner = await user("owner@example.com");
    const { summary } = await owner.repository.create({ name: "A", graph: graphOfSize(8000) });
    const id = summary.id;
    await owner.repository.publish(id, 1);
    const full = (await usageOf(db, owner.id))!.bytes;

    await expect(owner.repository.saveDraft(id, 1, graphOfSize(14_000))).rejects.toThrow(
      QuotaExceededError,
    );
    expect((await usageOf(db, owner.id))!.bytes).toBe(full);

    await owner.repository.saveDraft(id, 1, graphOfSize(10));
    expect((await usageOf(db, owner.id))!.bytes).toBeLessThan(full - 7000);

    await owner.repository.delete(id);
    expect(await usageOf(db, owner.id)).toMatchObject({ bytes: 0, workflows: 0 });
  });

  it("releases the space of a write that fails part way", async () => {
    const { db, user } = await setup({}, { createId: () => "same-id" });
    const owner = await user("owner@example.com");
    await owner.repository.create({ name: "First" });
    const before = await usageOf(db, owner.id);

    // The space is taken, then the insert fails.
    await expect(owner.repository.create({ name: "Second" })).rejects.toThrow();
    expect(await usageOf(db, owner.id)).toEqual(before);
  });

  it("keeps everything when deleting fails part way", async () => {
    const { db, config, owner, id, snapshot } = await ownedWorkflow();
    const before = { ...(await snapshot()), usage: await usageOf(db, owner.id) };

    const broken = new Proxy(db, {
      get(target, property) {
        if (property !== "collection") return Reflect.get(target, property) as unknown;
        return (name: string) => {
          const collection = target.collection(name);
          if (name === "runLogs") {
            collection.deleteMany = () => Promise.reject(new Error("disk on fire"));
          }
          return collection;
        };
      },
    });
    const store = (database: Db) =>
      new MongoWorkflowRepository(client, database, owner.id, {
        box: createCipherBox(config.ENCRYPTION_KEYS),
        quotaBytes: config.USER_QUOTA_BYTES,
      });

    await expect(store(broken).delete(id)).rejects.toThrow("disk on fire");
    expect({ ...(await snapshot()), usage: await usageOf(db, owner.id) }).toEqual(before);
    expect(await db.collection("runs").countDocuments()).toBe(1);

    await store(db).delete(id);
    for (const name of ["workflows", "versions", "runs", "runLogs"]) {
      expect([name, await db.collection(name).countDocuments()]).toEqual([name, 0]);
    }
  });
});

describe("secrets at rest", () => {
  /** Publishable, with a secret in a header and in sample output. */
  function secretGraph(): WorkflowGraph {
    const graph = graphOf(["a", "b"], [["a", "b"]]);
    const [trigger, request] = Object.values(graph.nodes);
    trigger!.type = "manual_trigger";
    trigger!.config = {};
    trigger!.sampleOutput = { password: "hunter2-sample" };
    request!.type = "http_request";
    request!.config = {
      ...nodeRegistry.get("http_request")!.defaults,
      headers: [
        { name: "Authorization", value: "Bearer sk-very-secret" },
        { name: "Accept", value: "text/plain" },
      ],
    };
    return graph;
  }

  it("encrypts secret headers and sample output, in drafts and versions", async () => {
    const world = await setup();
    const owner = await world.user("owner@example.com");
    const { summary } = await owner.repository.create({ name: "S", graph: secretGraph() });
    const version = await owner.repository.publish(summary.id, 1);

    for (const collection of ["workflows", "versions"]) {
      const stored = JSON.stringify(await world.db.collection(collection).find().toArray());
      expect(stored).not.toContain("sk-very-secret");
      expect(stored).not.toContain("hunter2-sample");
      expect(stored).toContain("text/plain");
      expect(stored).toContain("enc:v1:");
    }
    expect((await owner.repository.get(summary.id)).draft.graph).toEqual(secretGraph());
    expect(await owner.repository.getVersion(summary.id, 1)).toEqual(version);
    expect(JSON.stringify(version)).toContain("sk-very-secret");
  });

  it("reads old values after a key is added, and shows damage if a key is lost", async () => {
    const world = await setup();
    const owner = await world.user("owner@example.com");
    const { summary } = await owner.repository.create({ name: "S", graph: secretGraph() });
    const store = (keys: string) =>
      new MongoWorkflowRepository(client, world.db, owner.id, {
        box: createCipherBox(readKeys(keys)),
        quotaBytes: world.config.USER_QUOTA_BYTES,
      });

    const rotated = store(`${KEY("v2", 2)},${KEY("v1", 1)}`);
    expect((await rotated.get(summary.id)).draft.graph).toEqual(secretGraph());
    await rotated.saveDraft(summary.id, 1, secretGraph());
    const stored = await world.db.collection("workflows").findOne();
    expect(stored?.graph).toContain("enc:v2:");

    await expect(store(KEY("v1", 1)).get(summary.id)).rejects.toThrow("damaged");
  });

  it("cannot open a value copied into another account", () => {
    const box = createCipherBox(readKeys(KEY("v1", 1)));
    const sealed = box.seal("secret", "user-a");
    expect(box.open(sealed, "user-a")).toBe("secret");
    expect(() => box.open(sealed, "user-b")).toThrow();
  });
});

describe("pages", () => {
  it("returns long lists in pages that the client puts together", async () => {
    const { user } = await setup();
    const owner = await user("owner@example.com");
    for (let i = 0; i < 55; i++) await owner.repository.create({ name: `W${i}` });

    const first = (await (await owner.call("GET", "")).json()) as { items: unknown[]; next: string };
    expect(first.items).toHaveLength(50);
    expect(first.next).toBeTruthy();
    expect(await owner.repository.list()).toHaveLength(55);
  });
});

function readKeys(text: string) {
  return readServerConfig({
    MONGODB_URI: "x",
    BETTER_AUTH_SECRET: "x".repeat(32),
    BETTER_AUTH_URL: ORIGIN,
    ENCRYPTION_KEYS: text,
  })!.ENCRYPTION_KEYS;
}

/** A workflow and a way to look at what the run store holds for it. */
async function runWorld(env: Record<string, string> = {}) {
  const clock = movableClock();
  const world = await setup(env, clock);
  const owner = await world.user("owner@example.com");
  const { summary } = await owner.repository.create({ name: "Runs" });
  const id = summary.id;
  const records = () => world.db.collection("runs").find({}, { sort: { runId: 1 } }).toArray();
  const charged = async () =>
    (await world.db.collection<{ _id: string; bytes: number }>("runUsage").findOne({
      _id: owner.id,
    }))?.bytes ?? 0;
  const stored = async () =>
    (await records()).reduce((total, doc) => total + (doc.bytes as number), 0);
  const statuses = async () =>
    Object.fromEntries((await owner.repository.listRuns(id)).map((r) => [r.id, r.status]));
  return { ...world, clock, owner, id, records, charged, stored, statuses };
}

/** A log that has got as far as `steps` events after its start. */
function progressed(workflowId: string, runId: string, steps: number, status = "running") {
  const record = run(workflowId, runId, 1, status);
  const node = Object.keys(record.events[0]!.graph.nodes)[0]!;
  const more = Array.from({ length: steps }, (_, i) => ({
    type: "attemptStarted" as const,
    seq: i + 1,
    at: i + 1,
    nodeId: node as never,
    attempt: i + 1,
  }));
  return { ...record, events: [...record.events, ...more] };
}

/** A run log padded to about `size` bytes. */
function runOfSize(workflowId: string, runId: string, startedAt: number, size: number) {
  const record = run(workflowId, runId, startedAt, "succeeded");
  Object.assign(record.events[0]!, { padding: "x".repeat(size) });
  return record;
}

describe("repeated and late uploads", () => {
  it("counts a run once, however often it is sent", async () => {
    const { owner, id, records, charged, stored } = await runWorld();
    const sent = progressed(id, "r", 3, "succeeded");

    const results = await Promise.all(
      Array.from({ length: 6 }, () => owner.repository.saveRun(sent)),
    );
    await owner.repository.saveRun(sent);

    expect(results).toEqual(Array(6).fill(true));
    expect(await records()).toHaveLength(1);
    expect(await charged()).toBe(await stored());
  });

  it("never goes back to an older or unfinished state", async () => {
    const { owner, id, statuses, charged, stored } = await runWorld();
    await owner.repository.saveRun(progressed(id, "r", 3));
    await owner.repository.saveRun(progressed(id, "r", 1));
    expect((await owner.repository.getRun(id, "r")).events).toHaveLength(4);

    await owner.repository.saveRun(progressed(id, "r", 5, "succeeded"));
    await owner.repository.saveRun(progressed(id, "r", 9));

    expect(await statuses()).toEqual({ r: "succeeded" });
    expect((await owner.repository.getRun(id, "r")).events).toHaveLength(6);
    expect(await charged()).toBe(await stored());
  });

  it("does not bring back a deleted run", async () => {
    const { owner, id, charged } = await runWorld();
    await owner.repository.saveRun(progressed(id, "r", 1));
    await owner.repository.deleteRun(id, "r");

    expect(await owner.repository.saveRun(progressed(id, "r", 2, "succeeded"))).toBe(true);
    expect(await owner.repository.listRuns(id)).toEqual([]);
    expect(await charged()).toBe(0);
  });
});

describe("heartbeat", () => {
  it("keeps a quiet run alive, and marks it interrupted only once silent", async () => {
    const { owner, id, clock, statuses } = await runWorld();
    await owner.repository.saveRun(progressed(id, "r", 1));

    for (let i = 0; i < 5; i++) {
      clock.pass(HEARTBEAT_STALE_MS - 60_000);
      await owner.repository.heartbeat(id, "r");
    }
    expect(await statuses()).toEqual({ r: "running" });
    // Asking is not enough while the heartbeat is fresh.
    await owner.repository.setRunStatus(id, "r", "interrupted");
    expect(await statuses()).toEqual({ r: "running" });

    clock.pass();
    expect(await statuses()).toEqual({ r: "interrupted" });
  });

  it("takes a late update after the run was marked interrupted", async () => {
    const { owner, id, clock, statuses } = await runWorld();
    const interrupted = async () => {
      clock.pass();
      expect((await statuses()).r).toBe("interrupted");
    };
    await owner.repository.saveRun(progressed(id, "r", 1));

    // The same upload arriving again says nothing new.
    await interrupted();
    await owner.repository.saveRun(progressed(id, "r", 1));
    expect((await statuses()).r).toBe("interrupted");

    await owner.repository.heartbeat(id, "r");
    expect((await statuses()).r).toBe("running");

    await interrupted();
    await owner.repository.saveRun(progressed(id, "r", 2));
    expect((await statuses()).r).toBe("running");

    await interrupted();
    await owner.repository.saveRun(progressed(id, "r", 3, "succeeded"));
    expect((await statuses()).r).toBe("succeeded");

    // A heartbeat still on its way cannot reopen a finished run.
    await owner.repository.heartbeat(id, "r");
    expect((await statuses()).r).toBe("succeeded");
  });
});

describe("run budget", () => {
  const BUDGET = "20000";

  it("removes the oldest runs across workflows to stay within it", async () => {
    const { owner, id, charged, stored } = await runWorld({ USER_RUN_QUOTA_BYTES: BUDGET });
    const second = (await owner.repository.create({ name: "Other" })).summary.id;
    await owner.repository.saveRun(runOfSize(id, "oldest", 1, 6000));
    await owner.repository.saveRun(runOfSize(second, "older", 2, 6000));
    await owner.repository.saveRun(runOfSize(id, "newer", 3, 9000));

    expect((await owner.repository.listRuns(id)).map((r) => r.id)).toEqual(["newer"]);
    expect((await owner.repository.listRuns(second)).map((r) => r.id)).toEqual(["older"]);
    expect(await charged()).toBe(await stored());
    expect(await charged()).toBeLessThanOrEqual(20_000);

    expect(await owner.repository.saveRun(runOfSize(id, "huge", 4, 30_000))).toBe(false);
    expect(await charged()).toBe(await stored());
  });

  it("holds under concurrent uploads, and never drops a run still going", async () => {
    const { owner, id, charged, stored } = await runWorld({ USER_RUN_QUOTA_BYTES: BUDGET });
    const live = runOfSize(id, "live", 0, 8000);
    await owner.repository.saveRun({ ...live, status: "running" });

    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        owner.repository.saveRun(runOfSize(id, `r${i}`, i + 1, 5000)),
      ),
    );

    const kept = (await owner.repository.listRuns(id)).map((r) => r.id);
    expect(kept).toContain("live");
    expect(await charged()).toBe(await stored());
    expect(await charged()).toBeLessThanOrEqual(20_000);
    // No room beside the live run, so this one is refused rather than it.
    expect(await owner.repository.saveRun(runOfSize(id, "large", 9, 15_000))).toBe(false);
  });

  it("is apart from the workflow quota, in both directions", async () => {
    const { owner, id, db } = await runWorld({
      USER_RUN_QUOTA_BYTES: BUDGET,
      USER_QUOTA_BYTES: "3000",
    });
    for (let i = 0; i < 4; i++) {
      expect(await owner.repository.saveRun(runOfSize(id, `r${i}`, i, 8000))).toBe(true);
    }
    // Runs fill their budget; saving and publishing carry on.
    await owner.repository.saveDraft(id, 1, graphOfSize(100));
    await owner.repository.publish(id, 2);
    await expect(owner.repository.saveDraft(id, 2, graphOfSize(5000))).rejects.toThrow(
      QuotaExceededError,
    );
    // And a full workflow quota does not stop a run being kept.
    expect(await owner.repository.saveRun(runOfSize(id, "after", 9, 8000))).toBe(true);

    await owner.repository.delete(id);
    expect(await usageOf(db, owner.id)).toMatchObject({ bytes: 0, workflows: 0 });
    expect((await db.collection("runUsage").findOne())?.bytes).toBe(0);
  });

  it("does not count run uploads against the limit on saving drafts", async () => {
    const { owner, id } = await runWorld();
    const statuses: number[] = [];
    for (let i = 0; i < WRITES_PER_MINUTE; i += 50) {
      const batch = Array.from({ length: 50 }, () =>
        owner.call("POST", `/${id}/runs/x/heartbeat`),
      );
      statuses.push(...(await Promise.all(batch)).map((response) => response.status));
    }
    await owner.call("POST", `/${id}/runs/x/heartbeat`);

    expect((await owner.call("POST", `/${id}/runs/x/heartbeat`)).status).toBe(429);
    expect((await owner.repository.saveDraft(id, 1, graphOf(["a"]))).revision).toBe(2);
  });
});

describe("masking on the server", () => {
  it("lets no secret reach the database, whatever the client sent", async () => {
    const { owner, id, db } = await runWorld();
    const graph = graphOf(["a", "b"], [["a", "b"]]);
    const [first, second] = Object.values(graph.nodes);
    first!.sampleOutput = { note: "SECRET-sample" };
    second!.type = "http_request";
    second!.config = {
      headers: [{ name: "Authorization", value: "Bearer SECRET-header" }],
      mockBody: '{"password":"SECRET-inside-json"}',
      body: "copy of SECRET-header",
    };
    // What flows into a sensitive header is secret, whatever it is called.
    third(graph, "{{ nodes.a.code }}");

    const events = [
      { type: "runStarted", seq: 0, at: 0, source: { kind: "draft" }, graph },
      {
        type: "nodeSucceeded",
        seq: 1,
        at: 1,
        nodeId: first!.id,
        attempt: 1,
        output: { code: "SECRET-flowing", deep: [{ apiKey: "SECRET-by-name" }] },
      },
      {
        type: "nodeSucceeded",
        seq: 2,
        at: 2,
        nodeId: second!.id,
        attempt: 1,
        output: { echo: "SECRET-by-name", cookie: { inner: "SECRET-cookie" } },
        request: { headers: [{ name: "X-Auth-Token", value: "SECRET-request" }] },
      },
      {
        type: "attemptFailed",
        seq: 3,
        at: 3,
        nodeId: second!.id,
        attempt: 1,
        error: { code: "INTERNAL", message: "Refused SECRET-request and SECRET-inside-json" },
      },
    ];
    const response = await owner.call("PUT", `/${id}/runs/r`, {
      body: { source: { kind: "draft" }, status: "failed", startedAt: 1, events },
    });
    expect(response.status).toBe(200);

    for (const { name } of await db.listCollections().toArray()) {
      const stored = JSON.stringify(await db.collection(name).find().toArray());
      expect([name, stored.match(/SECRET-[a-z-]+/g)]).toEqual([name, null]);
    }
    expect(JSON.stringify(await owner.repository.getRun(id, "r"))).toContain("••••");
  });

  it("refuses a log that is not one, or too deeply nested to check", async () => {
    const { owner, id, records } = await runWorld();
    let deep: unknown = "x";
    for (let i = 0; i < 200; i++) deep = [deep];
    const bad = [{ events: [] }, { events: [{ type: "nodeStarted" }] }, { events: [deep] }];

    for (const patch of bad) {
      const response = await owner.call("PUT", `/${id}/runs/r`, {
        body: { ...upload(), ...patch },
      });
      expect(response.status).toBe(400);
    }
    expect(await records()).toEqual([]);
  });
});

/** Adds a request node whose secret header comes from another node's output. */
function third(graph: WorkflowGraph, expression: string) {
  const extra = graphOf(["c"]);
  const [node] = Object.values(extra.nodes);
  node!.type = "http_request";
  node!.config = { headers: [{ name: "Authorization", value: expression }] };
  Object.assign(graph.nodes, extra.nodes);
}

describe("a request that is cut off", () => {
  it("is refused as a bad request, not reported as a server fault", async () => {
    const { owner } = await ownedWorkflow();
    const body = new ReadableStream({ pull: (stream) => stream.error(new Error("aborted")) });

    expect((await owner.send("POST", "", body)).status).toBe(400);
  });
});

describe("importing", () => {
  it("imports each key once, however often and concurrently it is sent", async () => {
    const { db, user } = await setup();
    const owner = await user("owner@example.com");
    const input = { name: "Local", graph: graphOf(["a"]), importKey: "local-1" };

    const results = await Promise.all(
      Array.from({ length: 5 }, () => owner.repository.importWorkflow(input)),
    );
    await owner.repository.importWorkflow(input);

    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(await owner.repository.list()).toHaveLength(1);
    expect(await usageOf(db, owner.id)).toMatchObject({ workflows: 1 });

    // Keys are per user.
    const other = await user("other@example.com");
    expect(await other.repository.importWorkflow(input)).toEqual({ created: true });
  });

  it("reports what does not fit", async () => {
    const { user } = await setup({ USER_QUOTA_BYTES: "6000" });
    const owner = await user("owner@example.com");
    const send = (importKey: string) =>
      owner.repository.importWorkflow({ name: importKey, graph: graphOfSize(4000), importKey });

    await send("first");
    await expect(send("second")).rejects.toThrow(QuotaExceededError);
    expect(await send("first")).toEqual({ created: false });
  });

  it("needs a session", async () => {
    const { owner } = await ownedWorkflow();
    const body = { name: "x", graph: graphOf([]), importKey: "k" };
    const response = await owner.call("POST", "/import", { body, headers: { cookie: undefined } });
    expect(response.status).toBe(401);
  });
});

describe("a tab left open after the account changed", () => {
  it("cannot read or write under the new account", async () => {
    const { user, db } = await setup();
    const ada = await user("ada@example.com");
    const bob = await user("bob@example.com");
    // Bob's cookie, from a tab that still believes it is Ada's.
    const headers = { "x-flowforge-user": ada.id };

    for (const [method, path, body] of [
      ["GET", ""],
      ["POST", "", { name: "Ada's" }],
      ["POST", "/import", { name: "Ada's", graph: graphOf([]), importKey: "k" }],
    ] as const) {
      const response = await bob.call(method, path, { body, headers });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ code: "account_changed" });
    }
    expect(await db.collection("workflows").countDocuments()).toBe(0);
  });
});
