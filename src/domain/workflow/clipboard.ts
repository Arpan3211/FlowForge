import { z } from "zod";
import { renameInValue } from "@/domain/expressions/references";
import type { NodeCatalog } from "./catalog";
import { findTypeProblem } from "./connections";
import { nextKey, usedKeys } from "./factory";
import { stripSensitiveHeaders } from "./headers";
import { referencedKeys } from "./references";
import { edgeIdSchema, nodeIdSchema, workflowGraphSchema } from "./schema";
import type { NodeId, WorkflowEdge, WorkflowGraph, WorkflowNode } from "./types";
import { countSamples, withoutSamples } from "./versions";

const FORMAT = "flowforge.clipboard";
const PASTE_OFFSET = 40;
const payloadSchema = z.object({ format: z.literal(FORMAT), graph: workflowGraphSchema });

export interface Copied {
  /** Safe for the system clipboard: no sensitive headers or sample output. */
  text: string;
  /** Complete, to be kept in memory only. */
  fragment: WorkflowGraph;
  /** How many sensitive headers `text` leaves out. */
  removed: number;
  /** How many sample outputs `text` leaves out. */
  samples: number;
}

/** The chosen nodes and the connections between them, or null if none. */
export function copySelection(
  graph: WorkflowGraph,
  ids: ReadonlySet<NodeId>,
  catalog: NodeCatalog,
): Copied | null {
  const nodes = Object.values(graph.nodes).filter((node) => ids.has(node.id));
  if (nodes.length === 0) return null;

  const edges = Object.values(graph.edges).filter(
    (edge) => ids.has(edge.source) && ids.has(edge.target),
  );
  const fragment: WorkflowGraph = {
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
  };
  const safe = stripSensitiveHeaders(withoutSamples(fragment), catalog);
  return {
    text: JSON.stringify({ format: FORMAT, graph: safe.graph }),
    fragment,
    removed: safe.removed,
    samples: countSamples(fragment),
  };
}

/** Clipboard text can come from anywhere, so it is validated like an import. */
export function readClipboard(text: string, catalog: NodeCatalog): WorkflowGraph | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const payload = payloadSchema.safeParse(data);
  if (!payload.success || findTypeProblem(payload.data.graph, catalog)) return null;
  return payload.data.graph;
}

const spot = ({ x, y }: WorkflowNode["position"]) => `${x},${y}`;

/** Fresh ids and keys, shifted so copies never sit exactly on other nodes. */
export function preparePaste(
  graph: WorkflowGraph,
  fragment: WorkflowGraph,
  createId: () => string,
): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const originals = Object.values(fragment.nodes);
  const occupied = new Set(Object.values(graph.nodes).map((node) => spot(node.position)));
  const shifted = (node: WorkflowNode, offset: number) => ({
    x: node.position.x + offset,
    y: node.position.y + offset,
  });
  let offset = PASTE_OFFSET;
  while (originals.some((node) => occupied.has(spot(shifted(node, offset))))) {
    offset += PASTE_OFFSET;
  }

  const keys = usedKeys(graph);
  // New keys avoid dangling references, but a cut node gets its own key back.
  const taken = new Set([...keys, ...referencedKeys(graph), ...usedKeys(fragment)]);
  const ids = new Map<NodeId, NodeId>();
  const renames = new Map<string, string>();
  const copies = originals.map((node) => {
    const id = nodeIdSchema.parse(createId());
    let key = node.key;
    if (keys.has(key)) {
      key = nextKey(node.type, taken);
      renames.set(node.key, key);
    }
    keys.add(key);
    taken.add(key);
    ids.set(node.id, id);
    return { ...node, id, key, position: shifted(node, offset) };
  });
  // References among the pasted nodes follow their new keys.
  const nodes = renames.size
    ? copies.map((node) => ({
        ...node,
        config: renameInValue(node.config, renames) as WorkflowNode["config"],
      }))
    : copies;

  const edges = Object.values(fragment.edges).map((edge) => ({
    ...edge,
    id: edgeIdSchema.parse(createId()),
    source: ids.get(edge.source)!,
    target: ids.get(edge.target)!,
  }));
  return { nodes, edges };
}
