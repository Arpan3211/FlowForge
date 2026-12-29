import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authProvider } from "./auth";
import { readServerConfig } from "./config";

let server: MongoMemoryReplSet;
const clients: MongoClient[] = [];

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
}, 180_000);

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()));
  await server.stop();
});

const config = readServerConfig({
  MONGODB_URI: "mongodb://configured.example.test",
  BETTER_AUTH_SECRET: "test-only-secret-of-enough-length-000",
  BETTER_AUTH_URL: "https://app.example.test",
  ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 1).toString("base64")}`,
})!;

describe("authProvider", () => {
  it("connects again after a first connection that failed", async () => {
    // The database refuses at first, then lets us in.
    let reachable = false;
    const get = authProvider(config, () => {
      const uri = reachable ? server.getUri() : "mongodb://127.0.0.1:1/";
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 500 });
      clients.push(client);
      return client;
    });

    await expect(get().ready()).rejects.toThrow();
    reachable = true;

    await expect(get().ready()).resolves.toBeUndefined();
    expect(get()).toBe(get());
    expect(clients).toHaveLength(2);
  }, 30_000);
});
