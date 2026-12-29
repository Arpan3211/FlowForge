import { z } from "zod";
import { parseKeys } from "./crypto";

const whole = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

const schema = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default("flowforge"),
  BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 characters"),
  BETTER_AUTH_URL: z.url(),
  MAX_USERS: whole(50),
  AUTH_SIGNUPS_PER_HOUR: whole(5),
  ENCRYPTION_KEYS: z.string("Required").transform((text, ctx) => {
    try {
      return parseKeys(text);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: (error as Error).message });
      return z.NEVER;
    }
  }),
  USER_QUOTA_BYTES: whole(5_000_000),
  /** Run history, counted apart from workflows. */
  USER_RUN_QUOTA_BYTES: whole(2_000_000),
});

export type ServerConfig = z.infer<typeof schema>;

const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);

/**
 * Null without a database: the app then runs for guests only. A half-configured
 * server is an error, so it cannot start up insecure.
 */
export function readServerConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig | null {
  if (!env.MONGODB_URI) return null;
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Names and reasons only; never the values.
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Server configuration is incomplete. ${problems.join("; ")}`);
  }
  const { BETTER_AUTH_URL: url } = parsed.data;
  if (!url.startsWith("https://") && !isLocal(url)) {
    throw new Error("BETTER_AUTH_URL must use https, so that cookies are Secure.");
  }
  return parsed.data;
}
