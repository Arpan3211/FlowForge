import type { z } from "zod";
import type {
  draftSchema,
  versionSchema,
  edgeIdSchema,
  executionPolicySchema,
  nodeIdSchema,
  workflowEdgeSchema,
  workflowGraphSchema,
  workflowNodeSchema,
  workflowSummarySchema,
} from "./schema";

export type NodeId = z.infer<typeof nodeIdSchema>;
export type EdgeId = z.infer<typeof edgeIdSchema>;
export type ExecutionPolicy = z.infer<typeof executionPolicySchema>;
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;
export type WorkflowGraph = z.infer<typeof workflowGraphSchema>;

export type Draft = z.infer<typeof draftSchema>;
export type Version = z.infer<typeof versionSchema>;

/** A damaged version is still listed, so it is not silently lost. */
export type VersionEntry =
  | (Version & { damaged?: false })
  | { damaged: true; version: number };

/** Everything the list needs, so listing never loads graphs. */
export type WorkflowSummary = z.infer<typeof workflowSummarySchema> & {
  /** Set by `list()` when the stored summary cannot be read. */
  damaged?: boolean;
};

export type Json = WorkflowNode["config"][string];

export interface Workflow {
  summary: WorkflowSummary;
  draft: Draft;
}

export const emptyGraph = (): WorkflowGraph => ({ nodes: {}, edges: {} });
