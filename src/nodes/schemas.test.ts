import { describe, expect, it } from "vitest";
import { nodeRegistry } from "./registry";
import { nodeUi } from "./ui-registry";

/** The failing paths of a config built from the defaults plus a change. */
function invalid(type: string, change: object = {}) {
  const definition = nodeRegistry.get(type)!;
  const result = definition.configSchema.safeParse({ ...definition.defaults, ...change });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("node config rules", () => {
  it.each([...nodeRegistry.values()])("$type has one form field per config key", (definition) => {
    const fields = nodeUi(definition.type).fields.map((field) => field.name);
    expect(fields.sort()).toEqual(Object.keys(definition.defaults).sort());
  });

  it("requires a right-hand value only for two-sided operators", () => {
    expect(invalid("condition", { left: "a" })).toEqual(["right"]);
    expect(invalid("condition", { left: "a", operator: "isEmpty" })).toEqual([]);
    const operator = nodeUi("condition").fields.find((field) => field.name === "right")!;
    expect(operator.visibleWhen?.({ operator: "isEmpty" })).toBe(false);
  });

  it("checks addresses, but leaves templates to run time", () => {
    expect(invalid("http_request", { url: "example.com" })).toEqual(["url"]);
    expect(invalid("http_request", { url: "{{ nodes.a.url }}" })).toEqual([]);
    expect(invalid("email", { to: "nope", subject: "Hi" })).toEqual(["to"]);
    expect(invalid("email", { to: "ada@example.com", subject: "Hi" })).toEqual([]);
  });

  it("checks JSON, header names and ranges", () => {
    expect(invalid("webhook", { samplePayload: "{" })).toEqual(["samplePayload"]);
    const headers = [
      { name: "Accept", value: "a" },
      { name: "accept", value: "b" },
      { name: "bad name", value: "c" },
    ];
    expect(invalid("http_request", { headers }).sort()).toEqual(["headers.1.name", "headers.2.name"]);
    expect(invalid("delay", { durationMs: null })).toEqual(["durationMs"]);
    expect(invalid("delay", { durationMs: 60_001 })).toEqual(["durationMs"]);
  });
});
