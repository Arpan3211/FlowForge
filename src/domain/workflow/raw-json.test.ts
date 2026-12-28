import { describe, expect, it } from "vitest";
import { stringifyRaw } from "./raw-json";

describe("stringifyRaw", () => {
  it("matches JSON.stringify for ordinary data", () => {
    const data = { a: [1, "two", null, true], b: { "c d": {} }, e: [] };
    expect(stringifyRaw(data)).toBe(JSON.stringify(data));
  });

  it("survives what JSON.stringify cannot", () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i++) deep = [deep];
    expect(stringifyRaw(deep)).toHaveLength(200_001);

    const loop: Record<string, unknown> = { big: 1n };
    loop.self = loop;
    expect(stringifyRaw(loop)).toBe('{"big":"1","self":"[circular]"}');
  });
});
