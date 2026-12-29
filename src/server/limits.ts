import { createHmac } from "node:crypto";
import type { Db } from "mongodb";

/** Counters this app keeps itself, beside Better Auth's per-address ones. */
interface Window {
  _id: string;
  count: number;
  expiresAt: Date;
}

interface Counter {
  _id: string;
  count: number;
}

const windows = (db: Db) => db.collection<Window>("limits");
const counters = (db: Db) => db.collection<Counter>("counters");

/**
 * Better Auth builds its unique indexes in the background and does not wait, so
 * the first requests on a new database could write duplicates, after which the
 * index can never be built. The same indexes are made here, and awaited. The
 * names must match Better Auth's.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  const unique = (collection: string, field: string) =>
    db
      .collection(collection)
      .createIndex({ [field]: 1 }, { unique: true, name: `${collection}_${field}_uidx` });
  await Promise.all([
    unique("user", "email"),
    unique("session", "token"),
    unique("rateLimit", "key"),
    db.collection("workflows").createIndex({ userId: 1, _id: 1 }),
    db.collection("workflows").createIndex(
      { userId: 1, importKey: 1 },
      { unique: true, partialFilterExpression: { importKey: { $exists: true } } },
    ),
    db
      .collection("versions")
      .createIndex({ userId: 1, workflowId: 1, version: 1 }, { unique: true }),
    ...["runs", "runLogs", "deletedRuns"].map((name) =>
      db.collection(name).createIndex({ userId: 1, workflowId: 1, runId: 1 }, { unique: true }),
    ),
    db.collection("deletedRuns").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    windows(db).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    // Better Auth does not remove expired sessions by itself.
    db.collection("session").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

interface Limit {
  name: string;
  /** Who is limited. Stored only as a keyed hash. */
  subject: string;
  secret: string;
}

const keyOf = ({ name, subject, secret }: Limit) =>
  `${name}:${createHmac("sha256", secret).update(subject).digest("hex")}`;

/** Counts one attempt in a fixed window. A single atomic update. */
export async function consume(
  db: Db,
  limit: Limit & { max: number; windowSeconds: number },
  now = Date.now(),
): Promise<boolean> {
  const windowMs = limit.windowSeconds * 1000;
  const start = Math.floor(now / windowMs) * windowMs;
  const row = await windows(db).findOneAndUpdate(
    { _id: `${keyOf(limit)}:${start}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + windowMs) } },
    { upsert: true, returnDocument: "after" },
  );
  return row!.count <= limit.max;
}

export async function forget(db: Db, limit: Limit): Promise<void> {
  // Keys hold only hex after the name, so this matches that subject alone.
  await windows(db).deleteMany({ _id: { $regex: `^${keyOf(limit)}:` } });
}

/** Takes one of `max` places, or says there is none. Safe under concurrency. */
export async function takePlace(db: Db, name: string, max: number): Promise<boolean> {
  await counters(db).updateOne({ _id: name }, { $setOnInsert: { count: 0 } }, { upsert: true });
  const taken = await counters(db).updateOne(
    { _id: name, count: { $lt: max } },
    { $inc: { count: 1 } },
  );
  return taken.modifiedCount === 1;
}
