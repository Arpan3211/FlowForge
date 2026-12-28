import type { NodeCatalog, NodeTypeInfo } from "./catalog";
import { workflowGraphSchema } from "./schema";
import type { WorkflowGraph } from "./types";

/** Builds a valid graph from edge pairs such as ["a", "b"]. */
export function graphOf(ids: string[], links: [string, string][] = []): WorkflowGraph {
  const nodes = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        id,
        type: "delay",
        key: id,
        name: id.toUpperCase(),
        position: { x: 0, y: 0 },
        config: {},
        policy: { timeoutMs: 1000, maxAttempts: 1, backoffMs: 0 },
      },
    ]),
  );
  const edges = Object.fromEntries(
    links.map(([source, target]) => {
      const id = `${source}-${target}`;
      return [id, { id, source, sourcePort: "out", target }];
    }),
  );
  return workflowGraphSchema.parse({ nodes, edges });
}

const types: NodeTypeInfo[] = [
  { type: "manual_trigger", hasInput: false, outputs: ["out"] },
  { type: "delay", hasInput: true, outputs: ["out"] },
  { type: "condition", hasInput: true, outputs: ["true", "false"] },
  { type: "http_request", hasInput: true, outputs: ["out"], headerKeys: ["headers"] },
];

/** A stand-in for the registry, which the domain cannot import. */
export const testCatalog: NodeCatalog = new Map(types.map((info) => [info.type, info]));
