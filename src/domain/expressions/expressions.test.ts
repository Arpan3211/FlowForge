import { describe, expect, it } from "vitest";
import type { Json } from "@/domain/workflow/types";
import { complete } from "./complete";
import { MAX_DEPTH, MAX_TEXT_LENGTH } from "./limits";
import { listPaths } from "./paths";
import { findReferences, renameReferences } from "./references";
import { evaluateTemplate } from "./template";

const scope = {
  nodes: new Map<string, Json>([
    ["http_1", { status: 200, body: { email: "ada@example.com", tags: ["a", "b"], "x-id": 7 } }],
  ]),
};
const value = (source: string) => {
  const result = evaluateTemplate(source, scope);
  return result.ok ? result.value : `error: ${result.error}`;
};
const error = (source: string) => {
  const result = evaluateTemplate(source, scope);
  return result.ok ? null : result.error;
};

describe("evaluation", () => {
  it("keeps the type of a lone expression and joins mixed text", () => {
    expect(value("{{ nodes.http_1.body.tags }}")).toEqual(["a", "b"]);
    expect(value("To {{ nodes.http_1.body.email }}: {{ nodes.http_1.status }}")).toBe(
      "To ada@example.com: 200",
    );
  });

  it("handles operators, precedence, brackets and functions", () => {
    expect(value("{{ 1 + 2 * 3 }}")).toBe(7);
    expect(value("{{ (1 + 2) * 3 >= 9 && !false }}")).toBe(true);
    expect(value('{{ nodes["http_1"].body["x-id"] }}')).toBe(7);
    expect(value("{{ upper(join(nodes.http_1.body.tags, '+')) }}")).toBe("A+B");
    expect(value("{{ default(nodes.http_1.body.nope, 'none') }}")).toBe("none");
    expect(value("plain } text }}")).toBe("plain } text }}");
  });

  it("says what is missing", () => {
    expect(error("{{ nodes.http_1.body.emial }}")).toBe('"emial" does not exist');
    expect(error("{{ nodes.gone.x }}")).toBe('No data for "gone"');
  });
});

describe("blocked properties", () => {
  it.each(["__proto__", "constructor", "prototype"])("refuses %s however it is written", (name) => {
    for (const source of [
      `{{ nodes.http_1.${name} }}`,
      `{{ nodes.http_1["${name}"] }}`,
      `{{ nodes.${name} }}`,
      `{{ nodes["${name}"] }}`,
      // Built at run time, so only the evaluator can catch it.
      `{{ nodes.http_1["${name.slice(0, 3)}" + "${name.slice(3)}"] }}`,
    ]) {
      expect(error(source), source).toMatch(/cannot be used/);
    }
  });

  it("reaches own properties only", () => {
    expect(error("{{ nodes.http_1.toString }}")).toBe('"toString" does not exist');
    expect(error("{{ nodes.http_1.body.tags.map }}")).toBe('"map" does not exist');
    expect(error("{{ constructor('alert(1)') }}")).toBe('Unknown function "constructor"');
    expect(error("{{ window.location }}")).toBe('Unknown name "window"');
    expect(error("{{ this }}")).toBe('Unknown name "this"');
  });
});

describe("limits", () => {
  const nested = (open: string, close: string, times: number) =>
    `{{ ${open.repeat(times)}1${close.repeat(times)} }}`;

  it.each([
    ["brackets", nested("(", ")", 10_000 / 4)],
    ["negations", nested("!", "", 4_000)],
    ["a long member chain", `{{ nodes.a${".b".repeat(MAX_DEPTH)} }}`],
    ["a long sum", `{{ 1${" + 1".repeat(MAX_DEPTH)} }}`],
    ["nested calls", nested("upper(", ")", MAX_DEPTH)],
  ])("refuses %s", (_, source) => {
    expect(error(source)).toBe("The expression is too deeply nested");
  });

  it("allows ordinary nesting", () => {
    expect(value(nested("(", ")", 10))).toBe(1);
    expect(value(`{{ 1${" + 1".repeat(20)} }}`)).toBe(21);
  });

  it("bounds the size of input and output", () => {
    expect(error("x".repeat(10_001))).toBe("The text is too long");
    expect(error("{{ 1 }}".repeat(51))).toBe("Too many expressions");
    const big = { nodes: new Map<string, Json>([["a", "y".repeat(MAX_TEXT_LENGTH)]]) };
    const result = evaluateTemplate("{{ nodes.a + nodes.a }}", big);
    expect(result).toEqual({ ok: false, error: "The result is too long" });
  });
});

describe("malformed input", () => {
  it.each([
    ["{{", "The expression is incomplete"],
    ["{{ }}", "Expected a value"],
    ["{{ 1 + }}", "Expected a value"],
    ["{{ 1", "Missing closing }}"],
    ["{{ 1 2 }}", 'Unexpected "2"'],
    ["{{ 'abc }}", "Text is missing its closing quote"],
    ["{{ '\\q' }}", "Unknown escape in text"],
    ["{{ a # b }}", 'Unexpected character "#"'],
    ["{{ 1 # }}", 'Unexpected character "#"'],
    ["{{ nodes }}", "Write nodes.<key>"],
    ["{{ nodes[1] }}", "Write nodes.<key>"],
    ["{{ upper() }}", "Use upper(text)"],
    ["{{ 1 / 0 }}", "The result is not a number"],
    ["{{ 1 - 'a' }}", '"-" needs two numbers'],
    ["{{ x = 1 }}", 'Unexpected character "="'],
    ["{{ 1; 2 }}", 'Unexpected character ";"'],
  ])("explains %s", (source, message) => {
    expect(error(source)).toBe(message);
  });

  it("never throws on random input", () => {
    const pieces = ["{{", "}}", "nodes", ".", "[", "]", "(", ")", "'", '"', "+", "1", "a", " ", "\\"];
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 2000; i++) {
      const source = Array.from({ length: random(12) }, () => pieces[random(pieces.length)]).join("");
      expect(() => evaluateTemplate(source, scope), source).not.toThrow();
    }
  });
});

describe("references", () => {
  it("finds and renames them without touching other text", () => {
    const source = 'nodes.a {{ nodes.a.x + nodes["b"].y }} {{ upper(nodes.a.z) }}';
    expect(findReferences(source).map((ref) => ref.key)).toEqual(["a", "b", "a"]);
    const renames = new Map([["a", "a_2"], ["b", "b_2"]]);
    expect(renameReferences(source, renames)).toBe(
      'nodes.a {{ nodes.a_2.x + nodes["b_2"].y }} {{ upper(nodes.a_2.z) }}',
    );
  });
});

describe("suggestions", () => {
  const labels = (before: string) => complete(before, scope)?.options.map((o) => o.label);

  it("follows the path being typed", () => {
    expect(labels("{{ ")).toContain("nodes");
    expect(labels("{{ nodes.")).toEqual(["http_1"]);
    expect(labels("{{ nodes.http_1.")).toEqual([".status", ".body"]);
    expect(complete("{{ nodes.http_1.body.x", scope)?.options[2]?.insert).toBe('["x-id"] }}');
  });

  it("closes the expression when a suggestion ends the path", () => {
    const insert = (before: string, after = "") =>
      complete(before, scope, after)?.options[0]?.insert;

    expect(insert("{{ nodes.http_1.")).toBe(".status }}");
    // There is more to choose inside an object.
    expect(insert("{{ nodes.")).toBe("http_1");
    expect(insert("{{ nodes.http_1.", " }} and more")).toBe(".status");
    expect(insert("{{ upper(nodes.http_1.")).toBe(".status");
    expect(insert("{{ nodes.http_1.", " then {{ 1 }}")).toBe(".status }}");
  });

  it("stays quiet outside an expression", () => {
    expect(complete("nodes.", scope)).toBeNull();
    expect(complete("{{ 1 }} nodes.", scope)).toBeNull();
  });

  it("lists paths, showing one entry of a list", () => {
    expect(listPaths("nodes.a", { tags: ["x", "y"] }).map((entry) => entry.path)).toEqual([
      "nodes.a",
      "nodes.a.tags",
      "nodes.a.tags[0]",
    ]);
  });
});
