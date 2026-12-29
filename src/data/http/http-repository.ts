import type {
  Draft,
  Version,
  VersionEntry,
  Workflow,
  WorkflowGraph,
  WorkflowSummary,
} from "@/domain/workflow/types";
import { newestFirst } from "../records";
import {
  AlreadyPublishedError,
  CorruptWorkflowError,
  InvalidGraphError,
  QuotaExceededError,
  RevisionConflictError,
  VersionNotFoundError,
  WorkflowNotFoundError,
  type NewWorkflow,
  type WorkflowStore,
} from "../repository";
import { API_HEADER, type ApiErrorBody } from "./codes";

export class SignedOutError extends Error {
  override name = "SignedOutError";
}

/** Offline, or the server failed. The request may be tried again. */
export class ServerUnavailableError extends Error {
  override name = "ServerUnavailableError";
}

function toError(body: Partial<ApiErrorBody>, id: string): Error {
  const message = body.message ?? "The server could not be reached.";
  switch (body.code) {
    case "signed_out":
      return new SignedOutError(message);
    case "not_found":
      return new WorkflowNotFoundError(id);
    case "version_not_found":
      return new VersionNotFoundError();
    case "revision_conflict":
      return new RevisionConflictError(id);
    case "already_published":
      return new AlreadyPublishedError();
    case "invalid_graph":
      return new InvalidGraphError(body.reason ?? message);
    case "corrupt":
      return new CorruptWorkflowError(id, body.reason ?? message);
    case "quota":
      return new QuotaExceededError(message);
    case undefined:
    case "server_error":
    case "unavailable":
      return new ServerUnavailableError(message);
    default:
      return new Error(message);
  }
}

interface Page<T> {
  items: T[];
  next: string | null;
}

interface Options {
  baseUrl?: string;
  fetch?: typeof fetch;
}

/**
 * The same interface as the browser stores, over the workflow API. Not used by
 * the screens yet: that comes with signing in and importing (step 4).
 */
export class HttpWorkflowRepository implements WorkflowStore {
  constructor(private readonly options: Options = {}) {}

  async list(): Promise<WorkflowSummary[]> {
    return (await this.pages<WorkflowSummary>("", "cursor")).sort(newestFirst);
  }

  get(id: string): Promise<Workflow> {
    return this.send("GET", `/${encodeURIComponent(id)}`, id);
  }

  getRaw(id: string): Promise<unknown> {
    return this.send("GET", `/${encodeURIComponent(id)}/raw`, id);
  }

  create(input: NewWorkflow): Promise<Workflow> {
    return this.send("POST", "", "", { name: input.name, graph: input.graph });
  }

  async rename(id: string, name: string): Promise<void> {
    await this.send("PATCH", `/${encodeURIComponent(id)}`, id, { name });
  }

  async delete(id: string): Promise<void> {
    try {
      await this.send("DELETE", `/${encodeURIComponent(id)}`, id);
    } catch (error) {
      // Already gone, which is what was asked for.
      if (!(error instanceof WorkflowNotFoundError)) throw error;
    }
  }

  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft> {
    const path = `/${encodeURIComponent(id)}/draft`;
    return this.send("PUT", path, id, { revision: expectedRevision, graph });
  }

  publish(id: string, expectedRevision: number): Promise<Version> {
    const path = `/${encodeURIComponent(id)}/publish`;
    return this.send("POST", path, id, { revision: expectedRevision });
  }

  listVersions(id: string): Promise<VersionEntry[]> {
    return this.pages(`/${encodeURIComponent(id)}/versions`, "before", id);
  }

  getVersion(id: string, version: number): Promise<Version> {
    return this.send("GET", `/${encodeURIComponent(id)}/versions/${version}`, id);
  }

  private async pages<T>(path: string, parameter: string, id = ""): Promise<T[]> {
    const items: T[] = [];
    let next: string | null = null;
    do {
      const query: string = next ? `?${parameter}=${encodeURIComponent(next)}` : "";
      const page: Page<T> = await this.send("GET", path + query, id);
      items.push(...page.items);
      next = page.next;
    } while (next);
    return items;
  }

  private async send<T>(method: string, path: string, id: string, body?: unknown): Promise<T> {
    const request = this.options.fetch ?? fetch;
    let response: Response;
    let value: unknown;
    try {
      response = await request(`${this.options.baseUrl ?? ""}/api/workflows${path}`, {
        method,
        headers: {
          [API_HEADER]: "1",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      value = await response.json();
    } catch {
      throw new ServerUnavailableError("The server could not be reached.");
    }
    if (!response.ok) throw toError((value ?? {}) as Partial<ApiErrorBody>, id);
    return value as T;
  }
}
