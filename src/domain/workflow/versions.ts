import { isEqualJson } from "./equal";
import type { WorkflowGraph, WorkflowNode } from "./types";

const mapNodes = (
  graph: WorkflowGraph,
  change: (node: WorkflowNode) => WorkflowNode,
): WorkflowGraph => ({
  nodes: Object.fromEntries(
    (Object.values(graph.nodes) as WorkflowNode[]).map((node) => [node.id, change(node)]),
  ) as WorkflowGraph["nodes"],
  edges: graph.edges,
});

/**
 * Sample output is editing data, possibly pasted from a real API, and nothing
 * at run time reads it. It is never published.
 */
export const withoutSamples = (graph: WorkflowGraph): WorkflowGraph =>
  mapNodes(graph, (node) => {
    const copy = { ...node };
    delete copy.sampleOutput;
    return copy;
  });

/** Whether two graphs differ in anything a version records. */
export const sameAsVersion = (draft: WorkflowGraph, version: WorkflowGraph) =>
  isEqualJson(withoutSamples(draft), withoutSamples(version));

/** The version's graph, keeping the draft's samples for nodes that remain. */
export const restoredGraph = (draft: WorkflowGraph, version: WorkflowGraph): WorkflowGraph =>
  mapNodes(version, (node) => {
    const current = draft.nodes[node.id];
    return current?.type === node.type && current.sampleOutput !== undefined
      ? { ...node, sampleOutput: current.sampleOutput }
      : node;
  });

export const countSamples = (graph: WorkflowGraph): number =>
  (Object.values(graph.nodes) as WorkflowNode[]).filter((node) => node.sampleOutput !== undefined)
    .length;
