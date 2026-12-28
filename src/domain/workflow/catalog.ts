import type { z } from "zod";
import type { Simulate } from "@/domain/simulator/types";
import type { Json, WorkflowNode } from "./types";

/**
 * What the domain needs to know about a node type. Behaviour only: labels,
 * icons and form layout belong to the UI and never reach the domain.
 */
export interface NodeTypeInfo {
  readonly type: string;
  readonly hasInput: boolean;
  /** Output port ids. */
  readonly outputs: readonly string[];
  readonly configSchema?: z.ZodType;
  /** What the node does in a simulated run. It must not reach the network. */
  readonly simulate?: Simulate;
  readonly defaults?: WorkflowNode["config"];
  /** Config keys that are never evaluated, such as mock responses. */
  readonly literalKeys?: readonly string[];
  /** Config keys the current settings make irrelevant. */
  readonly inactiveKeys?: (config: WorkflowNode["config"]) => readonly string[];
  /** Config keys that hold `{ name, value }` header lists. */
  readonly headerKeys?: readonly string[];
  /** Example output for editing. `resolve` evaluates a template upstream. */
  readonly sample?: (config: WorkflowNode["config"], resolve: (text: string) => Json) => Json;
}

/** Passed in by the caller, so domain code never imports the registry. */
export type NodeCatalog = ReadonlyMap<string, NodeTypeInfo>;
