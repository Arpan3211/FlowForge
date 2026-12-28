import type { Position } from "./commands";
import { referencedKeys } from "./references";
import { nodeIdSchema } from "./schema";
import type { WorkflowGraph, WorkflowNode } from "./types";

export const DEFAULT_POLICY: WorkflowNode["policy"] = {
  timeoutMs: 30_000,
  maxAttempts: 1,
  backoffMs: 1_000,
};

/** The first free "<type>_<n>", used by expressions to refer to a node. */
export function nextKey(type: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n++) {
    const key = `${type}_${n}`;
    if (!taken.has(key)) return key;
  }
}

export const usedKeys = (graph: WorkflowGraph) =>
  new Set(Object.values(graph.nodes).map((node) => node.key));

interface NewNode {
  type: string;
  /** Numbered to give each node a readable name. */
  defaultName: string;
  defaults: WorkflowNode["config"];
}

export function createNode(
  graph: WorkflowGraph,
  { type, defaultName, defaults }: NewNode,
  position: Position,
  createId: () => string,
): WorkflowNode {
  // A dangling reference must not silently bind to a new node.
  const key = nextKey(type, new Set([...usedKeys(graph), ...referencedKeys(graph)]));
  const number = key.slice(type.length + 1);
  return {
    id: nodeIdSchema.parse(createId()),
    type,
    key,
    name: number === "1" ? defaultName : `${defaultName} ${number}`,
    position,
    config: structuredClone(defaults),
    policy: { ...DEFAULT_POLICY },
  };
}
