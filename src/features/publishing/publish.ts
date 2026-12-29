import {
  AlreadyPublishedError,
  RevisionConflictError,
  type WorkflowRepository,
} from "@/data/repository";
import type { NodeCatalog } from "@/domain/workflow/catalog";
import type { Version, WorkflowGraph } from "@/domain/workflow/types";
import { validateWorkflow } from "@/domain/workflow/validation";

export type PublishResult =
  | { ok: true; version: Version }
  | { ok: false; reason: "unwritten" | "invalid" | "unsaved" | "conflict"; message: string };

interface Options {
  repository: WorkflowRepository;
  catalog: NodeCatalog;
  workflowId: string;
  /** What is on screen now. */
  screen: () => { graph: WorkflowGraph; unwritten: ReadonlyMap<string, string> };
  /** Writes pending edits; null when that was not possible. */
  settle: () => Promise<number | null>;
}

/** Publishes exactly what is on screen, or says why it cannot. */
export async function publishDraft(options: Options): Promise<PublishResult> {
  const { repository, catalog, workflowId, screen, settle } = options;
  const { graph, unwritten } = screen();

  const [pending] = unwritten.values();
  if (pending) return { ok: false, reason: "unwritten", message: `${pending}. Fix it first.` };

  const errors = validateWorkflow(graph, catalog).filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    const what = errors.length === 1 ? "1 error" : `${errors.length} errors`;
    return { ok: false, reason: "invalid", message: `Fix ${what} before publishing.` };
  }

  const revision = await settle();
  const conflict = {
    ok: false,
    reason: "conflict",
    message: "Not published: the workflow was changed somewhere else.",
  } as const;
  if (revision === null) {
    return { ok: false, reason: "unsaved", message: "Not published: the draft could not be saved." };
  }
  if (screen().graph !== graph) {
    const message = "Not published: it changed while saving. Try again.";
    return { ok: false, reason: "unsaved", message };
  }

  try {
    return { ok: true, version: await repository.publish(workflowId, revision) };
  } catch (error) {
    if (error instanceof RevisionConflictError) return conflict;
    if (error instanceof AlreadyPublishedError) {
      return { ok: false, reason: "unsaved", message: error.message };
    }
    return { ok: false, reason: "unsaved", message: "Not published: storage failed." };
  }
}
