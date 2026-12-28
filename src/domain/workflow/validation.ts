import { findReferences } from "@/domain/expressions/references";
import { mightBeSkipped, upstreamOrder } from "./analysis";
import type { NodeCatalog } from "./catalog";
import type { NodeId, WorkflowGraph, WorkflowNode } from "./types";

export type Severity = "error" | "warning";

export interface Issue {
  /** Errors block publishing; warnings do not. */
  severity: Severity;
  code:
    | "noTrigger"
    | "manyTriggers"
    | "unknownType"
    | "invalidSetting"
    | "missingReference"
    | "notUpstream"
    | "maybeSkipped"
    | "unreachable";
  message: string;
  /** Absent for problems with the workflow as a whole. */
  nodeId?: NodeId;
  /** The setting at fault, such as `["headers", 0, "value"]`. */
  path?: readonly (string | number)[];
}

// A node object never changes, so its own checks are done once.
const settingCache = new WeakMap<WorkflowNode, { catalog: NodeCatalog; issues: Issue[] }>();

function settingIssues(node: WorkflowNode, catalog: NodeCatalog): Issue[] {
  const cached = settingCache.get(node);
  if (cached?.catalog === catalog) return cached.issues;

  const info = catalog.get(node.type);
  let issues: Issue[] = [];
  if (!info) {
    issues = [
      {
        severity: "error",
        code: "unknownType",
        message: `Unknown node type "${node.type}".`,
        nodeId: node.id,
      },
    ];
  } else if (info.configSchema) {
    // Defaults fill keys older nodes lack, exactly as the form shows them.
    const config = { ...info.defaults, ...node.config };
    const inactive = new Set(info.inactiveKeys?.(config));
    const result = info.configSchema.safeParse(config);
    issues = (result.error?.issues ?? []).flatMap((issue) => {
      const path = issue.path as (string | number)[];
      if (inactive.has(String(path[0]))) return [];
      return [
        {
          severity: "error" as const,
          code: "invalidSetting" as const,
          message: issue.message,
          nodeId: node.id,
          path,
        },
      ];
    });
  }
  settingCache.set(node, { catalog, issues });
  return issues;
}

type Path = (string | number)[];

function textsIn(value: unknown, path: Path): { text: string; path: Path }[] {
  if (typeof value === "string") return value.includes("{{") ? [{ text: value, path }] : [];
  if (Array.isArray(value)) return value.flatMap((child, i) => textsIn(child, [...path, i]));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => textsIn(child, [...path, key]));
}

export interface ReferenceProblem {
  severity: Severity;
  code: "missingReference" | "notUpstream" | "maybeSkipped";
  message: string;
}

/** What is wrong with the node references in one piece of text. */
export function createReferenceChecker(graph: WorkflowGraph, catalog: NodeCatalog) {
  const byKey = new Map(
    (Object.values(graph.nodes) as WorkflowNode[]).map((node) => [node.key, node]),
  );
  const upstreamOf = new Map<NodeId, Set<NodeId>>();
  const skips = new Map<string, boolean>();

  return (nodeId: NodeId, text: string): ReferenceProblem[] => {
    const keys = new Set(findReferences(text).map((ref) => ref.key));
    return [...keys].flatMap((key): ReferenceProblem[] => {
      const source = byKey.get(key);
      if (!source) {
        const message = `No node has the key "${key}". It may have been deleted.`;
        return [{ severity: "error", code: "missingReference", message }];
      }
      let upstream = upstreamOf.get(nodeId);
      if (!upstream) upstreamOf.set(nodeId, (upstream = new Set(upstreamOrder(graph, nodeId))));
      if (source.id === nodeId || !upstream.has(source.id)) {
        const message = `"${source.name}" does not run before this node.`;
        return [{ severity: "error", code: "notUpstream", message }];
      }
      const pair = `${source.id} ${nodeId}`;
      let skipped = skips.get(pair);
      if (skipped === undefined) {
        skips.set(pair, (skipped = mightBeSkipped(graph, catalog, source.id, nodeId)));
      }
      if (!skipped) return [];
      const message = `"${source.name}" might be skipped when this node runs.`;
      return [{ severity: "warning", code: "maybeSkipped", message }];
    });
  };
}

function reachableFrom(graph: WorkflowGraph, start: NodeId): Set<NodeId> {
  const next = new Map<NodeId, NodeId[]>();
  for (const { source, target } of Object.values(graph.edges)) {
    const targets = next.get(source);
    if (targets) targets.push(target);
    else next.set(source, [target]);
  }
  const seen = new Set([start]);
  // A set iterates over what is added while it is being walked.
  for (const id of seen) for (const target of next.get(id) ?? []) seen.add(target);
  return seen;
}

/** The one set of rules, used while editing and again when publishing. */
export function validateWorkflow(graph: WorkflowGraph, catalog: NodeCatalog): Issue[] {
  const nodes = Object.values(graph.nodes) as WorkflowNode[];
  const triggers = nodes.filter((node) => catalog.get(node.type)?.hasInput === false);
  const issues: Issue[] = [];

  if (triggers.length === 0) {
    issues.push({
      severity: "error",
      code: "noTrigger",
      message: "Add a trigger: a Manual Trigger or a Webhook.",
    });
  } else if (triggers.length > 1) {
    for (const node of triggers) {
      issues.push({
        severity: "error",
        code: "manyTriggers",
        message: "A workflow needs exactly one trigger. Remove the others.",
        nodeId: node.id,
      });
    }
  }

  const reached = triggers.length === 1 ? reachableFrom(graph, triggers[0]!.id) : null;
  const check = createReferenceChecker(graph, catalog);

  for (const node of nodes) {
    issues.push(...settingIssues(node, catalog));
    if (reached && !reached.has(node.id)) {
      issues.push({
        severity: "warning",
        code: "unreachable",
        message: "The trigger does not lead here, so this node will not run.",
        nodeId: node.id,
      });
    }

    const info = catalog.get(node.type);
    const ignored = new Set([
      ...(info?.literalKeys ?? []),
      ...(info?.inactiveKeys?.({ ...info.defaults, ...node.config }) ?? []),
    ]);
    for (const [key, value] of Object.entries(node.config)) {
      if (ignored.has(key)) continue;
      for (const { text, path } of textsIn(value, [key])) {
        for (const problem of check(node.id, text)) {
          issues.push({ ...problem, nodeId: node.id, path });
        }
      }
    }
  }
  return issues;
}
