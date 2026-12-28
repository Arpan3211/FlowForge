import type { z } from "zod";
import type {
  edgeIdSchema,
  executionPolicySchema,
  nodeIdSchema,
  workflowEdgeSchema,
  workflowGraphSchema,
  workflowNodeSchema,
} from "./schema";

export type NodeId = z.infer<typeof nodeIdSchema>;
export type EdgeId = z.infer<typeof edgeIdSchema>;
export type ExecutionPolicy = z.infer<typeof executionPolicySchema>;
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;
export type WorkflowGraph = z.infer<typeof workflowGraphSchema>;

/** Everything the list needs, so listing never loads graphs. */
export interface WorkflowSummary {
  id: string;
  name: string;
  nodeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Draft {
  workflowId: string;
  /** Increases on every save; used to detect conflicting writers. */
  revision: number;
  graph: WorkflowGraph;
}

export interface Workflow {
  summary: WorkflowSummary;
  draft: Draft;
}

export const emptyGraph = (): WorkflowGraph => ({ nodes: {}, edges: {} });
