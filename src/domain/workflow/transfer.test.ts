import { describe, expect, it } from "vitest";
import { MAX_CONFIG_DEPTH } from "./schema";
import { graphOf, testCatalog } from "./test-fixtures";
import { copySelection } from "./clipboard";
import { isSensitiveEntry, isSensitiveHeader, maskHeaders, MASK } from "./headers";
import { stringifyRaw } from "./raw-json";
import { parseWorkflowFile, serializeWorkflow } from "./transfer";

const workflow = { name: "Orders", graph: graphOf(["a", "b"], [["a", "b"]]) };
const file = serializeWorkflow(workflow, "2026-01-01T00:00:00.000Z", testCatalog).text;
const edit = (patch: object) => JSON.stringify({ ...JSON.parse(file), ...patch });
const errorFor = (text: string) => {
  const result = parseWorkflowFile(text, testCatalog);
  return result.ok ? null : result.error;
};

describe("workflow files", () => {
  it("round-trips a workflow", () => {
    expect(parseWorkflowFile(file, testCatalog)).toEqual({ ok: true, workflow });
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

describe("sensitive headers", () => {
  const headers = [
    { name: "Authorization", value: "Bearer s3cret-1" },
    { name: "X-API-Key", value: "s3cret-2" },
    { name: "Cookie", value: "s3cret-3" },
    { name: "Accept", value: "application/json" },
  ];
  const graph = graphOf(["a"]);
  Object.assign(Object.values(graph.nodes)[0]!, { type: "http_request", config: { headers } });
  const ids = new Set(Object.values(graph.nodes).map((node) => node.id));

  it("recognises secret-bearing names only", () => {
    for (const name of ["authorization", "Set-Cookie", "x-auth-token", "Api_Key", "X-Secret"]) {
      expect(isSensitiveHeader(name), name).toBe(true);
    }
    for (const name of ["Accept", "Content-Type", "X-Author", "User-Agent"]) {
      expect(isSensitiveHeader(name), name).toBe(false);
    }
  });

  it("masks values for display and logs", () => {
    expect(maskHeaders(headers).map((header) => header.value)).toEqual([
      MASK,
      MASK,
      MASK,
      "application/json",
    ]);
  });

  it("never leaves the app in an export, the clipboard or a raw download", () => {
    const exported = serializeWorkflow({ name: "n", graph }, "now", testCatalog);
    const copied = copySelection(graph, ids, testCatalog)!;
    const raw = stringifyRaw({ draft: { graph } }, isSensitiveEntry);

    for (const text of [exported.text, copied.text, raw]) {
      expect(text).not.toContain("s3cret");
      expect(text).toContain("application/json");
    }
    expect(exported.removed).toBe(3);
    // The stored graph itself is untouched.
    expect(JSON.stringify(graph)).toContain("s3cret-1");
  });
});

describe("sample output leaving the app", () => {
  const graph = graphOf(["a"]);
  Object.values(graph.nodes)[0]!.sampleOutput = { note: "pasted-response" };
  const workflow = { name: "n", graph };

  it("is left out of exports unless asked for", () => {
    const plain = serializeWorkflow(workflow, "now", testCatalog);
    expect(plain.text).not.toContain("pasted-response");
    expect(plain.samples).toBe(1);

    const full = serializeWorkflow(workflow, "now", testCatalog, { includeSamples: true });
    expect(full.text).toContain("pasted-response");
    expect(full.samples).toBe(0);
  });

  it("is left out of the clipboard but kept for pasting in this tab", () => {
    const copied = copySelection(graph, new Set(Object.values(graph.nodes).map((n) => n.id)), testCatalog)!;
    expect(copied.text).not.toContain("pasted-response");
    expect(copied.samples).toBe(1);
    expect(Object.values(copied.fragment.nodes)[0]!.sampleOutput).toEqual({ note: "pasted-response" });
  });
});
