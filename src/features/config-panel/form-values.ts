import { z } from "zod";
import type { NodePatch } from "@/domain/workflow/commands";
import { executionPolicySchema, workflowNameSchema } from "@/domain/workflow/schema";
import type { WorkflowNode } from "@/domain/workflow/types";
import type { NodeDefinition } from "@/nodes/definition";

export interface NodeFormValues {
  name: string;
  config: Record<string, unknown>;
  policy: Record<keyof WorkflowNode["policy"], number | null>;
}

export const formSchema = (definition: NodeDefinition) =>
  z.object({
    name: workflowNameSchema,
    config: definition.configSchema,
    policy: executionPolicySchema,
  });

/** Defaults fill keys that older saved nodes do not have yet. */
export const toFormValues = (node: WorkflowNode, definition: NodeDefinition): NodeFormValues =>
  structuredClone({
    name: node.name,
    config: { ...definition.defaults, ...node.config },
    policy: node.policy,
  });

type Json = WorkflowNode["config"][string];

/** A detached JSON copy; an emptied number input becomes null, never NaN. */
function toJson(value: unknown): Json {
  if (Array.isArray(value)) return value.map(toJson);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toJson(child)]));
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return typeof value === "string" || typeof value === "boolean" ? value : null;
}

/**
 * What may be written to the graph. A draft accepts an invalid config, but an
 * invalid name or policy would make the graph unsaveable, so those wait.
 */
export function toPatch(values: NodeFormValues): NodePatch {
  const name = workflowNameSchema.safeParse(values.name);
  const policy = executionPolicySchema.safeParse(values.policy);
  return {
    config: toJson(values.config) as WorkflowNode["config"],
    ...(name.success && { name: name.data }),
    ...(policy.success && { policy: policy.data }),
  };
}
