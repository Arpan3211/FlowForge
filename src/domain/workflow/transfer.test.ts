import { describe, expect, it } from "vitest";
import { graphOf } from "./test-fixtures";
import { parseWorkflowFile, serializeWorkflow } from "./transfer";

const workflow = { name: "Orders", graph: graphOf(["a", "b"], [["a", "b"]]) };
const file = serializeWorkflow(workflow, "2026-01-01T00:00:00.000Z");
const edit = (patch: object) => JSON.stringify({ ...JSON.parse(file), ...patch });
const errorFor = (text: string) => {
  const result = parseWorkflowFile(text);
  return result.ok ? null : result.error;
};

describe("workflow files", () => {
  it("round-trips a workflow", () => {
    expect(parseWorkflowFile(file)).toEqual({ ok: true, workflow });
  });

  it("explains why a file is rejected", () => {
    expect(errorFor("{oops")).toBe("The file is not valid JSON.");
    expect(errorFor('{"a":1}')).toBe("This is not a FlowForge workflow file.");
    expect(errorFor(edit({ schemaVersion: 2 }))).toMatch(/newer version/);
    expect(errorFor(edit({ name: "  " }))).toBe("Invalid workflow (name): Enter a name");
    expect(errorFor(edit({ graph: { nodes: 1, edges: {} } }))).toMatch(/graph\.nodes/);
  });
});
