import { MongoClient, type Db } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HttpWorkflowRepository } from "@/data/http/http-repository";
import {
  QuotaExceededError,
  RevisionConflictError,
  type RepositoryOptions,
} from "@/data/repository";
import { describeWorkflowStore, tickingClock } from "@/data/store-contract";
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
    return { id: user.id, call, repository };
  }

  return { config, db, api, user };
}

const usageOf = (db: Db, userId: string) =>
  db.collection<{ _id: string; bytes: number; workflows: number }>("usage").findOne({
    _id: userId,
  });

/** What the usage record should say, counted from what is really stored. */
async function storedBytes(db: Db, userId: string) {
  let total = 0;
  for (const name of ["workflows", "versions", "runs", "runLogs"]) {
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

describeWorkflowStore("http", async () => {
  const { db, user } = await setup();
  const owner = await user("owner@example.com");
  const workflows = db.collection<{ _id: string }>("workflows");
  return {
    repository: owner.repository,
    corruptDraft: async (id, { revision, graph }) => {
      await workflows.updateOne({ _id: id }, { $set: { revision, graph: JSON.stringify(graph) } });
    },
    corruptSummary: async (id, patch) => {
      await workflows.updateOne({ _id: id }, { $set: patch });
    },
  };
});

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
];

async function ownedWorkflow() {
  const world = await setup();
  const owner = await world.user("owner@example.com");
  const { summary } = await owner.repository.create({ name: "Private", graph: graphOfSize(1) });
  await owner.repository.publish(summary.id, 1);
  const snapshot = async () => ({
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
      if (path.endsWith("/versions")) expect(JSON.parse(text)).toEqual({ items: [], next: null });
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
    const run = { userId: owner.id, workflowId: id, runId: "r", bytes: 100 };
    await db.collection("runs").insertOne({ ...run });
    await db.collection("runLogs").insertOne({ ...run });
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
