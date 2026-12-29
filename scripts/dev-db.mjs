// A local MongoDB for development: no account or install needed.
import { mkdirSync } from "node:fs";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const PORT = 27018; // Not 27017, so it never clashes with an installed MongoDB.
const dbPath = ".mongo-data";
mkdirSync(dbPath, { recursive: true });

const server = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port: PORT, dbPath }],
});
console.log(`MongoDB is running. In .env.local:\nMONGODB_URI=${server.getUri()}`);

const stop = async () => {
  await server.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
