import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { MongoClient } from "mongodb";
import { readServerConfig, type ServerConfig } from "./config";
import { consume, ensureIndexes, forget, takePlace } from "./limits";

/** Sign-in attempts allowed per email address, from any number of addresses. */
export const EMAIL_ATTEMPTS = 10;
const EMAIL_WINDOW_SECONDS = 15 * 60;

const DAY = 24 * 60 * 60;

export function createAuth(
  config: ServerConfig,
  client: MongoClient,
  onUnreachable?: () => void,
) {
  const db = client.db(config.MONGODB_DB);
  const secret = config.BETTER_AUTH_SECRET;
  const byEmail = (email: unknown) => ({
    name: "sign-in-email",
    subject: String(email).trim().toLowerCase(),
    secret,
  });
  let indexes: Promise<void> | undefined;
  // Tried again after a failure, so a database that was down is not fatal.
  const ready = () =>
    (indexes ??= ensureIndexes(db).catch((error: unknown) => {
      indexes = undefined;
      onUnreachable?.();
      throw error;
    }));

  const auth = betterAuth({
    appName: "FlowForge",
    baseURL: config.BETTER_AUTH_URL,
    secret,
    database: mongodbAdapter(db, { client }),
    telemetry: { enabled: false },
    // On by default, except under NODE_ENV=test. Stated, so tests check the
    // behaviour that ships.
    advanced: { disableCSRFCheck: false, disableOriginCheck: false },
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    // No cookie cache, so signing out takes effect at once.
    session: { expiresIn: 7 * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    // By client address. Counted in the database: serverless memory is not shared.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        // Every page load asks, and an office can share one address.
        "/get-session": { window: 60, max: 600 },
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 3600, max: config.AUTH_SIGNUPS_PER_HOUR },
      },
    },
    hooks: {
      // Better Auth counts by address only, so email is counted here.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const allowed = await consume(db, {
          ...byEmail(ctx.body?.email),
          max: EMAIL_ATTEMPTS,
          windowSeconds: EMAIL_WINDOW_SECONDS,
        });
        if (!allowed) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many attempts for this email. Try again later.",
          });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await forget(db, byEmail(ctx.body?.email));
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          async before() {
            if (!(await takePlace(db, "users", config.MAX_USERS))) {
              throw new APIError("FORBIDDEN", {
                message: "Sign-ups are closed: the account limit has been reached.",
              });
            }
          },
        },
      },
    },
  });
  return {
    config,
    client,
    db,
    ready,
    /** Who is asking. `cookies` renews the session and must be sent back. */
    async session(headers: Headers) {
      await ready();
      const result = await auth.api.getSession({ headers, returnHeaders: true });
      return {
        userId: result.response?.user.id ?? null,
        cookies: result.headers.getSetCookie(),
      };
    },
    /** The same list of origins that guards the account routes. */
    async trusts(origin: string): Promise<boolean> {
      return (await auth.$context).isTrustedOrigin(origin);
    },
    /** Every request goes through this, never `auth.handler` directly. */
    async handle(request: Request): Promise<Response> {
      await ready();
      return auth.handler(request);
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Hands out one instance, and a new one with a new client after the database
 * could not be reached: a client whose first connection failed stays closed.
 */
export function authProvider(
  config: ServerConfig,
  connect = () => new MongoClient(config.MONGODB_URI),
): () => Auth {
  let current: Auth | undefined;
  return () => {
    if (current) return current;
    const client = connect();
    const auth = createAuth(config, client, () => {
      if (current === auth) current = undefined;
      void client.close().catch(() => {});
    });
    current = auth;
    return auth;
  };
}

let provider: (() => Auth) | null | undefined;

/** One per server process, made on first use so that building needs no database. */
export function getAuth(): Auth | null {
  if (provider === undefined) {
    const config = readServerConfig();
    provider = config && authProvider(config);
  }
  return provider && provider();
}
