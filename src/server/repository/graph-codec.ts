import { isSensitiveEntry } from "@/domain/workflow/headers";
import type { WorkflowGraph } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import type { CipherBox } from "../crypto";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Applies `change` to the secret places of a graph: sensitive header values and
 * sample output. Takes any shape, because stored data may be damaged.
 */
function mapSecrets(
  graph: unknown,
  change: (value: string) => string,
  sample: (value: unknown) => unknown,
): unknown {
  if (!isObject(graph) || !isObject(graph.nodes)) return graph;
  const nodes = Object.entries(graph.nodes).map(([id, node]) => {
    if (!isObject(node)) return [id, node];
    const result: Json = { ...node };
    if (result.sampleOutput !== undefined) result.sampleOutput = sample(result.sampleOutput);
    if (isObject(result.config)) {
      const type = String(result.type);
      // An unknown type is treated cautiously.
      const keys = nodeRegistry.has(type)
        ? (nodeRegistry.get(type)!.headerKeys ?? [])
        : ["headers"];
      const config = { ...result.config };
      for (const key of keys) {
        const list = config[key];
        if (!Array.isArray(list)) continue;
        config[key] = list.map((entry: unknown) =>
          isSensitiveEntry(entry) && typeof (entry as Json).value === "string"
            ? { ...(entry as Json), value: change((entry as Json).value as string) }
            : entry,
        );
      }
      result.config = config;
    }
    return [id, result];
  });
  return { ...graph, nodes: Object.fromEntries(nodes) };
}

/** A graph is stored as text, so no node setting is read as a database field. */
export function encodeGraph(graph: WorkflowGraph, box: CipherBox, owner: string): string {
  return JSON.stringify(
    mapSecrets(
      graph,
      (value) => (value ? box.seal(value, owner) : value),
      (value) => box.seal(JSON.stringify(value), owner),
    ),
  );
}

/** Throws when the text or one of its sealed values cannot be read. */
export function decodeGraph(text: string, box: CipherBox, owner: string): unknown {
  return mapSecrets(
    JSON.parse(text),
    (value) => box.open(value, owner),
    (value) =>
      typeof value === "string" && value.startsWith("enc:")
        ? (JSON.parse(box.open(value, owner)) as unknown)
        : value,
  );
}
