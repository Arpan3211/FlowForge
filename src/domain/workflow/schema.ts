import { z } from "zod";
import { connectionSignature } from "./connections";
import { exceedsDepth } from "./depth";
import { findCycle } from "./graph";

/** Names that would reach Object.prototype if used as a property name. */
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);

const identifier = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid id")
  .refine((value) => !RESERVED.has(value), "Reserved id");

export const nodeIdSchema = identifier.brand<"NodeId">();
export const edgeIdSchema = identifier.brand<"EdgeId">();

export const nodeKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, "Keys use lowercase letters, digits and _")
  .refine((value) => !RESERVED.has(value), "Reserved key");

export const workflowNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(100, "Use 100 characters or fewer");

const wholeNumber = (min: number, max: number) => {
  const message = `Enter a whole number from ${min} to ${max}`;
  return z.int(message).min(min, message).max(max, message);
};

export const executionPolicySchema = z.object({
  timeoutMs: wholeNumber(1, 600_000),
  maxAttempts: wholeNumber(1, 10),
  backoffMs: wholeNumber(0, 60_000),
});

export const MAX_CONFIG_DEPTH = 32;

/** The depth check runs first: z.json() is recursive and would overflow. */
const bounded = <S extends z.ZodType>(label: string, schema: S) =>
  z
    .unknown()
    .superRefine((value, ctx) => {
      if (exceedsDepth(value, MAX_CONFIG_DEPTH)) {
        ctx.addIssue({
          code: "custom",
          message: `${label} is nested more than ${MAX_CONFIG_DEPTH} levels deep`,
        });
      }
    })
    .pipe(schema);

const configSchema = bounded("Config", z.record(z.string(), z.json()));
export const sampleOutputSchema = bounded("Sample output", z.json());

export const workflowNodeSchema = z.object({
  id: nodeIdSchema,
  /** Looked up in the node registry. */
  type: z.string().min(1).max(64),
  /** Stable handle used by expressions; renaming a node never changes it. */
  key: nodeKeySchema,
  name: z.string().min(1).max(100),
  position: z.object({ x: z.number(), y: z.number() }),
  /** Validated per node type. A draft may hold an invalid config. */
  config: configSchema,
  policy: executionPolicySchema,
  /** Example data the user typed, for suggestions and previews only. */
  sampleOutput: sampleOutputSchema.optional(),
});

export const workflowEdgeSchema = z.object({
  id: edgeIdSchema,
  source: nodeIdSchema,
  sourcePort: z.string().min(1).max(64),
  target: nodeIdSchema,
});

/** Structural integrity only; business rules live in domain/validation. */
export const workflowGraphSchema = z
  .object({
    nodes: z.record(nodeIdSchema, workflowNodeSchema),
    edges: z.record(edgeIdSchema, workflowEdgeSchema),
  })
  .superRefine((graph, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const keys = new Set<string>();
    const connections = new Set<string>();

    for (const [id, node] of Object.entries(graph.nodes)) {
      if (node.id !== id) fail(`Node "${id}" is stored under the wrong id`);
      if (keys.has(node.key)) fail(`Two nodes share the key "${node.key}"`);
      keys.add(node.key);
    }
    for (const [id, edge] of Object.entries(graph.edges)) {
      if (edge.id !== id) fail(`Edge "${id}" is stored under the wrong id`);
      if (!Object.hasOwn(graph.nodes, edge.source)) {
        fail(`Edge "${id}" starts at a missing node`);
      }
      if (!Object.hasOwn(graph.nodes, edge.target)) {
        fail(`Edge "${id}" ends at a missing node`);
      }
      const signature = connectionSignature(edge);
      if (connections.has(signature)) fail(`Edge "${id}" duplicates another connection`);
      connections.add(signature);
    }
    if (findCycle(graph)) fail("The connections form a loop");
  });

export const workflowSummarySchema = z.object({
  id: z.string().min(1),
  name: workflowNameSchema,
  nodeCount: z.int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const draftSchema = z.object({
  workflowId: z.string().min(1),
  /** Increases on every save; used to detect conflicting writers. */
  revision: z.int().min(1),
  graph: workflowGraphSchema,
});

/** A published copy of a graph. Never changed once written. */
export const versionSchema = z.object({
  workflowId: z.string().min(1),
  version: z.int().min(1),
  name: workflowNameSchema,
  publishedAt: z.iso.datetime(),
  graph: workflowGraphSchema,
});
