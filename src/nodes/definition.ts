import type { LucideIcon } from "lucide-react";
import type { z } from "zod";
import type { NodeTypeInfo } from "@/domain/workflow/catalog";
import type { WorkflowNode } from "@/domain/workflow/types";

/**
 * Everything about one node type lives in its definition. Form fields arrive in
 * milestone 3 and the simulator in milestone 6.
 */
export interface NodeDefinition extends NodeTypeInfo {
  readonly description: string;
  readonly icon: LucideIcon;
  readonly configSchema: z.ZodType<WorkflowNode["config"]>;
  readonly defaults: WorkflowNode["config"];
}

/** Type-checks a definition's defaults against its own schema. */
export function defineNode<S extends z.ZodType<WorkflowNode["config"]>>(
  definition: Omit<NodeDefinition, "configSchema" | "defaults"> & {
    configSchema: S;
    defaults: z.output<S>;
  },
): NodeDefinition {
  return definition;
}

export const SINGLE_OUTPUT = [{ id: "out", label: "Output" }] as const;
