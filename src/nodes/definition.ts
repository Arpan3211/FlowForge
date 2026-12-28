import type { z } from "zod";
import { RunFailure, type Simulate } from "@/domain/simulator/types";
import type { NodeTypeInfo } from "@/domain/workflow/catalog";
import type { WorkflowNode } from "@/domain/workflow/types";

/**
 * The behaviour of one node type. Its presentation lives in the `ui.ts` next to
 * it.
 */
export interface NodeDefinition<T extends string = string> extends NodeTypeInfo {
  readonly type: T;
  readonly configSchema: z.ZodType<WorkflowNode["config"]>;
  readonly defaults: WorkflowNode["config"];
  readonly simulate: Simulate;
}

/** Type-checks a definition's defaults against its own schema. */
export function defineNode<
  const T extends string,
  S extends z.ZodType<WorkflowNode["config"]>,
>(
  definition: Omit<NodeDefinition<T>, "configSchema" | "defaults"> & {
    configSchema: S;
    defaults: z.output<S>;
  },
): NodeDefinition<T> {
  return definition;
}

export const SINGLE_OUTPUT = ["out"] as const;

export const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** Parsed JSON for sample data, or null while it is not valid. */
export function parsedJson(value: unknown): WorkflowNode["config"][string] {
  try {
    return JSON.parse(textOf(value)) as WorkflowNode["config"][string];
  } catch {
    return null;
  }
}

/** Mock data the user wrote; a mistake in it fails the node. */
export function mockJson(value: unknown, what: string): WorkflowNode["config"][string] {
  try {
    return JSON.parse(textOf(value)) as WorkflowNode["config"][string];
  } catch {
    throw new RunFailure("INVALID_INPUT", `The ${what} is not valid JSON.`);
  }
}
