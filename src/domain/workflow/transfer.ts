import { z } from "zod";
import type { NodeCatalog } from "./catalog";
import { findTypeProblem } from "./connections";
import { workflowGraphSchema, workflowNameSchema } from "./schema";
import { stripSensitiveHeaders } from "./headers";
import type { WorkflowGraph } from "./types";

export const FILE_FORMAT = "flowforge.workflow";
export const SCHEMA_VERSION = 1;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const headerSchema = z.object({
  format: z.literal(FILE_FORMAT),
  schemaVersion: z.int().min(1),
});

const fileSchema = headerSchema.extend({
  name: workflowNameSchema,
  graph: workflowGraphSchema,
});

export interface ImportedWorkflow {
  name: string;
  graph: WorkflowGraph;
}

export type ImportResult =
  | { ok: true; workflow: ImportedWorkflow }
  | { ok: false; error: string };

/** Sensitive headers are removed; `removed` says how many. */
export function serializeWorkflow(
  { name, graph }: ImportedWorkflow,
  exportedAt: string,
  catalog: NodeCatalog,
): { text: string; removed: number } {
  const safe = stripSensitiveHeaders(graph, catalog);
  const file = {
    format: FILE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    name,
    exportedAt,
    graph: safe.graph,
  };
  return { text: JSON.stringify(file, null, 2), removed: safe.removed };
}

/** Treats the file as untrusted input. */
export function parseWorkflowFile(text: string, catalog: NodeCatalog): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }

  const header = headerSchema.safeParse(data);
  if (!header.success) {
    return { ok: false, error: "This is not a FlowForge workflow file." };
  }
  if (header.data.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: "The file was made by a newer version of FlowForge.",
    };
  }

  const file = fileSchema.safeParse(data);
  if (!file.success) {
    const issue = file.error.issues[0];
    const where = issue?.path.join(".") || "file";
    return { ok: false, error: `Invalid workflow (${where}): ${issue?.message}` };
  }
  const problem = findTypeProblem(file.data.graph, catalog);
  if (problem) return { ok: false, error: problem };

  return { ok: true, workflow: { name: file.data.name, graph: file.data.graph } };
}
