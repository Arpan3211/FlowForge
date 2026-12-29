import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth, EMAIL_ATTEMPTS } from "./auth";
import { readServerConfig } from "./config";

const URL = "https://app.example.test";
const PASSWORD = "a long test password";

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

/** Each test has its own database, so limits and places do not carry over. */
async function setup(env: Record<string, string> = {}) {
  const config = readServerConfig({
    MONGODB_URI: server.getUri(),
    MONGODB_DB: `test${++databases}`,
    BETTER_AUTH_SECRET: "test-only-secret-of-enough-length-000",
    BETTER_AUTH_URL: URL,
    ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 1).toString("base64")}`,
    AUTH_SIGNUPS_PER_HOUR: "100",
    ...env,
  })!;
  const auth = createAuth(config, client);
  const db = client.db(config.MONGODB_DB);

  const call = (
    path: string,
    { body, cookie, ip = "203.0.113.1", origin = URL }: Call = {},
  ) =>
    auth.handle(
      new Request(`${URL}/api/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          "x-forwarded-for": ip,
          origin,
          ...(body && { "content-type": "application/json" }),
          ...(cookie && { cookie }),
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
  const signUp = (email: string, options: Call = {}) =>
    call("/sign-up/email", { body: { email, password: PASSWORD, name: email }, ...options });
  const signIn = (email: string, password = PASSWORD, options: Call = {}) =>
    call("/sign-in/email", { body: { email, password }, ...options });
  return { db, ready: auth.ready, call, signUp, signIn };
}

interface Call {
  body?: object;
  cookie?: string;
  ip?: string;
  origin?: string;
}

const cookieOf = (response: Response) => response.headers.getSetCookie()[0]!.split(";")[0]!;

describe("accounts", () => {
  it("signs up with a hashed password and a locked-down cookie", async () => {
    const { db, signUp, call } = await setup();
    const response = await signUp("ada@example.com");
    expect(response.status).toBe(200);

    const [cookie] = response.headers.getSetCookie();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const stored = JSON.stringify(await db.collection("account").find().toArray());
    expect(stored).not.toContain(PASSWORD);

    const session = await call("/get-session", { cookie: cookieOf(response) });
    expect((await session.json()).user.email).toBe("ada@example.com");
  });

  it("does not accept a token read from the database without its signature", async () => {
    const { db, signUp, call } = await setup();
    const cookie = cookieOf(await signUp("ada@example.com"));
    const [stored] = await db.collection("session").find().toArray();
    const forged = `${cookie.split("=")[0]}=${stored!.token}`;

    expect(await (await call("/get-session", { cookie: forged })).json()).toBeNull();
  });

  it("ends the session on sign-out", async () => {
    const { db, signUp, call } = await setup();
    const cookie = cookieOf(await signUp("ada@example.com"));
    expect((await call("/sign-out", { body: {}, cookie })).status).toBe(200);

    expect(await (await call("/get-session", { cookie })).json()).toBeNull();
    expect(await db.collection("session").countDocuments()).toBe(0);
  });

  it("refuses writes from another origin", async () => {
    const { db, signUp, call } = await setup();
    const cookie = cookieOf(await signUp("ada@example.com"));
    const origin = "https://evil.example.test";

    expect((await call("/sign-out", { body: {}, cookie, origin })).status).toBe(403);
    expect(await db.collection("session").countDocuments()).toBe(1);
  });
});

describe("limits", () => {
  it("limits sign-in by email, whatever address the attempts come from", async () => {
    const { signUp, signIn } = await setup();
    await signUp("ada@example.com");
    const statuses = [];
    for (let i = 0; i < EMAIL_ATTEMPTS; i++) {
      const ip = `198.51.100.${i}`;
      statuses.push((await signIn("ADA@example.com", "wrong password 123", { ip })).status);
    }
    expect(new Set(statuses)).toEqual(new Set([401]));

    // Even the right password waits, and other accounts are not affected.
    expect((await signIn("ada@example.com", PASSWORD, { ip: "198.51.100.99" })).status).toBe(429);
    expect((await signIn("bob@example.com", PASSWORD, { ip: "198.51.100.98" })).status).toBe(401);
  });

  it("forgets the attempts after a successful sign-in", async () => {
    const { db, signUp, signIn } = await setup();
    await signUp("ada@example.com");
    await signIn("ada@example.com", "wrong password 123");
    expect(await db.collection("limits").countDocuments()).toBe(1);

    await signIn("ada@example.com");
    expect(await db.collection("limits").countDocuments()).toBe(0);
  });

  it("limits sign-ups from one address", async () => {
    const { signUp } = await setup({ AUTH_SIGNUPS_PER_HOUR: "2" });
    expect((await signUp("a@example.com")).status).toBe(200);
    expect((await signUp("b@example.com")).status).toBe(200);
    expect((await signUp("c@example.com")).status).toBe(429);
    expect((await signUp("c@example.com", { ip: "198.51.100.7" })).status).toBe(200);
  });

  it("keeps one counter per caller from the very first requests", async () => {
    const { db, call } = await setup();
    await Promise.all(Array.from({ length: 10 }, () => call("/get-session")));

    expect(await db.collection("rateLimit").countDocuments()).toBe(1);
    const indexes = await db.collection("rateLimit").indexes();
    expect(indexes.find((index) => index.name === "rateLimit_key_uidx")?.unique).toBe(true);
  });

  it("never creates more accounts than allowed, even all at once", async () => {
    const { db, signUp } = await setup({ MAX_USERS: "3" });
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, i) => signUp(`u${i}@example.com`, { ip: `198.51.100.${i}` })),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(3);
    expect(await db.collection("user").countDocuments()).toBe(3);
  });
});

describe("configuration", () => {
  const full = {
    MONGODB_URI: "mongodb://localhost",
    BETTER_AUTH_SECRET: "x".repeat(32),
    BETTER_AUTH_URL: "https://app.example.test",
    ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 1).toString("base64")}`,
  };

  it("requires whole encryption keys, without printing them", () => {
    expect(() => readServerConfig({ ...full, ENCRYPTION_KEYS: undefined })).toThrow(
      /ENCRYPTION_KEYS/,
    );
    expect(() => readServerConfig({ ...full, ENCRYPTION_KEYS: "v1:c2hvcnQ=" })).toThrow(
      /ENCRYPTION_KEYS(?!.*c2hvcnQ)/,
    );
  });

  it("is off without a database", () => {
    expect(readServerConfig({})).toBeNull();
  });

  it("refuses a weak secret or an insecure address, without printing values", () => {
    expect(() => readServerConfig({ ...full, BETTER_AUTH_SECRET: "short-one" })).toThrow(
      /BETTER_AUTH_SECRET(?!.*short-one)/,
    );
    expect(() => readServerConfig({ ...full, BETTER_AUTH_URL: "http://example.com" })).toThrow(
      /https/,
    );
    expect(readServerConfig({ ...full, BETTER_AUTH_URL: "http://localhost:3000" })).not.toBeNull();
  });
});
