// The production server with a throwaway database, for the browser tests.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const port = process.argv[2];
const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const next = spawn("npx", ["next", "start", "--port", port], {
  stdio: "inherit",
  env: {
    ...process.env,
    MONGODB_URI: database.getUri(),
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_URL: `http://localhost:${port}`,
    AUTH_SIGNUPS_PER_HOUR: "1000",
    ENCRYPTION_KEYS: `v1:${randomBytes(32).toString("base64")}`,
  },
});

const stop = async () => {
  next.kill();
  await database.stop();
  process.exit(0);
};
next.on("exit", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
