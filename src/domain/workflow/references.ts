import { findReferences, stringsIn } from "@/domain/expressions/references";
import type { NodeCatalog } from "./catalog";
import type { NodeId, WorkflowGraph, WorkflowNode } from "./types";
import { createReferenceChecker, type ReferenceProblem } from "./validation";

/** Keys any expression points at, including ones whose node is gone. */
export const referencedKeys = (graph: WorkflowGraph): Set<string> =>
  new Set(
    (Object.values(graph.nodes) as WorkflowNode[])
      .flatMap((node) => stringsIn(node.config))
      .flatMap((text) => findReferences(text).map((ref) => ref.key)),
  );

/** The problems in one field of one node, shown beneath it. */
export const referenceProblems = (
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  nodeId: NodeId,
  text: string,
): ReferenceProblem[] => createReferenceChecker(graph, catalog)(nodeId, text);
