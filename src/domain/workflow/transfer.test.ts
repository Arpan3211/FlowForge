import { describe, expect, it } from "vitest";
import { MAX_CONFIG_DEPTH } from "./schema";
import { nodeRegistry } from "@/nodes/registry";
import { graphOf } from "./test-fixtures";
import { parseWorkflowFile, serializeWorkflow } from "./transfer";

const workflow = { name: "Orders", graph: graphOf(["a", "b"], [["a", "b"]]) };
const file = serializeWorkflow(workflow, "2026-01-01T00:00:00.000Z");
const edit = (patch: object) => JSON.stringify({ ...JSON.parse(file), ...patch });
const errorFor = (text: string) => {
  const result = parseWorkflowFile(text, nodeRegistry);
  return result.ok ? null : result.error;
};

describe("workflow files", () => {
  it("round-trips a workflow", () => {
    expect(parseWorkflowFile(file, nodeRegistry)).toEqual({ ok: true, workflow });
  });

  it("explains why a file is rejected", () => {
    expect(errorFor("{oops")).toBe("The file is not valid JSON.");
    expect(errorFor('{"a":1}')).toBe("This is not a FlowForge workflow file.");
    expect(errorFor(edit({ schemaVersion: 2 }))).toMatch(/newer version/);
    expect(errorFor(edit({ name: "  " }))).toBe("Invalid workflow (name): Enter a name");
    expect(errorFor(edit({ graph: { nodes: 1, edges: {} } }))).toMatch(/graph\.nodes/);
  });

  it("rejects over-nested config with a clear message instead of crashing", () => {
    const nested = (depth: number) =>
      file.replace('"config": {}', `"config": {"d": ${"[".repeat(depth)}${"]".repeat(depth)}}`);

    expect(errorFor(nested(100_000))).toMatch(/nested more than 32 levels/);
    expect(errorFor(nested(MAX_CONFIG_DEPTH))).toMatch(/nested more than/);
    // The config object itself is the first level.
    expect(errorFor(nested(MAX_CONFIG_DEPTH - 1))).toBeNull();
  });

  it("rejects duplicate connections and unknown node types", () => {
    const data = JSON.parse(file);
    data.graph.edges.again = { ...data.graph.edges["a-b"], id: "again" };
    expect(errorFor(JSON.stringify(data))).toMatch(/duplicates another connection/);

    const unknown = JSON.parse(file);
    unknown.graph.nodes.a.type = "nonsense";
    expect(errorFor(JSON.stringify(unknown))).toBe("Unknown node type “nonsense”.");
  });
});
