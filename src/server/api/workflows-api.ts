import { z, ZodError } from "zod";
import {
  API_HEADER,
  USER_HEADER,
  type ApiErrorBody,
  type ApiErrorCode,
} from "@/data/http/codes";
import {
  AlreadyPublishedError,
  CorruptWorkflowError,
  InvalidGraphError,
  QuotaExceededError,
  RevisionConflictError,
  RunNotFoundError,
  VersionNotFoundError,
  WorkflowNotFoundError,
  type RepositoryOptions,
} from "@/data/repository";
import { exceedsDepth } from "@/domain/workflow/depth";
import { workflowNameSchema } from "@/domain/workflow/schema";
import type { RunEvent } from "@/domain/simulator/types";
import type { WorkflowGraph } from "@/domain/workflow/types";
import type { Auth } from "../auth";
import { createCipherBox } from "../crypto";
import { consume } from "../limits";
import { MongoWorkflowRepository } from "../repository/mongo-repository";
import { MongoRunHistory } from "../repository/mongo-run-history";

/** A 2 MB graph and the JSON around it. */
export const MAX_BODY_BYTES = 2_100_000;
export const WRITES_PER_MINUTE = 300;

const BASE = "/api/workflows";

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const workflowId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** A graph in a run log nests deeper than one on its own. */
const MAX_EVENT_DEPTH = 64;
const versionNumber = z.coerce.number().int().min(1);
const revision = z.int().min(1);
// Checked in full by the store, with the same schema as every other write.
const graph = z.custom<WorkflowGraph>((value) => typeof value === "object" && value !== null);
const bodies = {
  create: z.strictObject({ name: workflowNameSchema, graph: graph.optional() }),
  import: z.strictObject({ name: workflowNameSchema, graph, importKey: workflowId }),
  rename: z.strictObject({ name: workflowNameSchema }),
  draft: z.strictObject({ revision, graph }),
  publish: z.strictObject({ revision }),
  run: z.strictObject({
    source: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("draft") }),
      z.strictObject({ kind: z.literal("version"), version: z.int().min(1) }),
    ]),
    status: z.enum(["running", "succeeded", "failed", "cancelled", "timedOut"]),
    startedAt: z.int().min(0),
    retryOf: workflowId.optional(),
    note: z.string().max(200).optional(),
    // The depth check comes first: masking walks the values recursively.
    events: z.custom<RunEvent[]>(
      (value) => Array.isArray(value) && !exceedsDepth(value, MAX_EVENT_DEPTH),
      "This run log cannot be read.",
    ),
  }),
  status: z.strictObject({ status: z.literal("interrupted") }),
};

const tooLarge = () => new ApiError(413, "too_large", "This is too large to save.");

/** Stops reading at the limit, whatever the Content-Length header claimed. */
async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read().catch(() => {
      // The sender went away, for example by closing the tab.
      throw new ApiError(400, "invalid_request", "The request was cut off.");
    });
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiError(400, "invalid_request", "The request is not valid JSON.");
  }
}

type Store = MongoWorkflowRepository;

interface Call {
  store: Store;
  runs: MongoRunHistory;
  run: string;
  request: Request;
  url: URL;
  id: string;
  version: string;
}

type Handler = (call: Call) => Promise<unknown>;

const body = async <T>(call: Call, schema: z.ZodType<T>) =>
  schema.parse(await readBody(call.request));

/** Keyed by the path under /api/workflows, with ids replaced by their names. */
const routes: Record<string, Partial<Record<string, Handler>>> = {
  "": {
    GET: ({ store, url }) => {
      const after = url.searchParams.get("cursor");
      return store.listPage(after === null ? undefined : workflowId.parse(after));
    },
    POST: async (call) => call.store.create(await body(call, bodies.create)),
  },
  import: {
    POST: async (call) => call.store.importWorkflow(await body(call, bodies.import)),
  },
  ":id": {
    GET: ({ store, id }) => store.get(id),
    PATCH: async (call) => call.store.rename(call.id, (await body(call, bodies.rename)).name),
    DELETE: ({ store, id }) => store.delete(id),
  },
  ":id/raw": { GET: ({ store, id }) => store.getRaw(id) },
  ":id/draft": {
    PUT: async (call) => {
      const { revision, graph } = await body(call, bodies.draft);
      return call.store.saveDraft(call.id, revision, graph);
    },
  },
  ":id/publish": {
    POST: async (call) => call.store.publish(call.id, (await body(call, bodies.publish)).revision),
  },
  ":id/versions": {
    GET: ({ store, id, url }) => {
      const before = url.searchParams.get("before");
      return store.versionsPage(id, before === null ? undefined : versionNumber.parse(before));
    },
  },
  ":id/versions/:version": {
    GET: ({ store, id, version }) => store.getVersion(id, versionNumber.parse(version)),
  },
  ":id/runs": {
    GET: ({ runs, id }) => runs.listRuns(id),
    DELETE: ({ runs, id }) => runs.deleteRuns(id),
  },
  ":id/runs/:run": {
    GET: ({ runs, id, run }) => runs.getRun(id, run),
    PUT: async (call) => {
      const sent = await body(call, bodies.run);
      return { kept: await call.runs.saveRun({ ...sent, id: call.run, workflowId: call.id }) };
    },
    PATCH: async (call) => {
      await body(call, bodies.status);
      await call.runs.setRunStatus(call.id, call.run);
    },
    DELETE: ({ runs, id, run }) => runs.deleteRun(id, run),
  },
  ":id/runs/:run/heartbeat": {
    POST: ({ runs, id, run }) => runs.heartbeat(id, run),
  },
};

function match(path: string) {
  const [id, part, item, action, ...rest] = path.split("/").filter(Boolean);
  const names: Record<string, string> = { versions: ":version", runs: ":run" };
  const name = item === undefined ? undefined : names[part ?? ""];
  if (rest.length > 0 || (item !== undefined && !name)) return null;
  // "import" is a word, not an id; ids are longer and never equal it.
  const first = id === "import" && !part ? id : id && ":id";
  const pattern = [first, part, name, action].filter(Boolean).join("/");
  const methods = Object.hasOwn(routes, pattern) ? routes[pattern] : undefined;
  if (!methods) return null;
  const version = part === "versions" ? (item ?? "") : "";
  const run = part === "runs" ? (item ?? "") : "";
  return { methods, id: id ?? "", version, run };
}

const reply = (status: number, value: unknown, cookies: string[] = []) => {
  const response = Response.json(value ?? null, {
    status,
    headers: { "cache-control": "no-store" },
  });
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
};

function failure(error: unknown): [number, ApiErrorBody] {
  const as = (status: number, code: ApiErrorCode, reason?: string): [number, ApiErrorBody] => [
    status,
    { code, message: (error as Error).message, reason },
  ];
  if (error instanceof ApiError) return as(error.status, error.code);
  if (error instanceof WorkflowNotFoundError) return as(404, "not_found");
  if (error instanceof VersionNotFoundError) return as(404, "version_not_found");
  if (error instanceof RunNotFoundError) return as(404, "run_not_found");
  if (error instanceof RevisionConflictError) return as(409, "revision_conflict");
  if (error instanceof AlreadyPublishedError) return as(409, "already_published");
  if (error instanceof InvalidGraphError) return as(400, "invalid_graph", error.reason);
  if (error instanceof CorruptWorkflowError) return as(422, "corrupt", error.reason);
  if (error instanceof QuotaExceededError) return as(507, "quota");
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? "Invalid request";
    return [400, { code: "invalid_request", message }];
  }
  // The name only: a message could quote stored data.
  console.error("Workflow API failed:", error instanceof Error ? error.name : "unknown");
  return [500, { code: "server_error", message: "Something went wrong on the server." }];
}

/** The guard in front of every route: session, request origin and write rate. */
export function createWorkflowsApi(auth: Auth, options: RepositoryOptions = {}) {
  const { config, client, db } = auth;
  const box = createCipherBox(config.ENCRYPTION_KEYS);

  /** A page on another site can send cookies, but not these. */
  async function checkSameSite(request: Request) {
    const origin = request.headers.get("origin");
    const json =
      !request.body || request.headers.get("content-type")?.startsWith("application/json");
    if (!origin || !(await auth.trusts(origin)) || !request.headers.get(API_HEADER) || !json) {
      throw new ApiError(403, "forbidden", "This request did not come from FlowForge.");
    }
  }

  return async function handle(request: Request): Promise<Response> {
    let cookies: string[] = [];
    try {
      const url = new URL(request.url);
      const found = match(url.pathname.slice(BASE.length));
      if (!found) throw new ApiError(404, "not_found", "No such route.");

      const session = await auth.session(request.headers);
      cookies = session.cookies;
      if (!session.userId) throw new ApiError(401, "signed_out", "Sign in to continue.");
      // Another tab may have signed in as someone else since this one loaded.
      const meant = request.headers.get(USER_HEADER);
      if (meant !== null && meant !== session.userId) {
        throw new ApiError(401, "account_changed", "You are signed in as someone else now.");
      }

      const handler = found.methods[request.method];
      if (!handler) throw new ApiError(405, "invalid_request", "Method not allowed.");

      if (request.method !== "GET") {
        await checkSameSite(request);
        const allowed = await consume(db, {
          // Apart, so that a busy run cannot use up what autosave needs.
          name: found.run ? "run-write" : "write",
          subject: session.userId,
          secret: config.BETTER_AUTH_SECRET,
          max: WRITES_PER_MINUTE,
          windowSeconds: 60,
        });
        if (!allowed) throw new ApiError(429, "rate_limited", "Too many changes. Wait a moment.");
      }
      if (found.run && !workflowId.safeParse(found.run).success) {
        throw new ApiError(404, "run_not_found", "This run cannot be read.");
      }
      if (found.id && !workflowId.safeParse(found.id).success) {
        throw new ApiError(404, "not_found", "This workflow no longer exists.");
      }

      const store = new MongoWorkflowRepository(client, db, session.userId, {
        ...options,
        box,
        quotaBytes: config.USER_QUOTA_BYTES,
      });
      const runs = new MongoRunHistory(client, db, session.userId, {
        now: options.now,
        quotaBytes: config.USER_RUN_QUOTA_BYTES,
      });
      const { id, version, run } = found;
      const call = { store, runs, request, url, id, version, run };
      return reply(200, await handler(call), cookies);
    } catch (error) {
      const [status, value] = failure(error);
      return reply(status, value, cookies);
    }
  };
}
