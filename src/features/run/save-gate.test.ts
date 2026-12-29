import { describe, expect, it } from "vitest";
import { createSaveGate } from "./save-gate";

describe("createSaveGate", () => {
  it("never holds back writes to a local store", () => {
    const gate = createSaveGate(undefined);
    gate.wrote(["x".repeat(1_000_000)]);
    expect(gate.ready()).toBe(true);
  });

  it("waits longer the larger the last write was", () => {
    let time = 0;
    const gate = createSaveGate(10_000, () => time);
    gate.wrote(["x".repeat(200_000)]);

    time = 19_000;
    expect(gate.ready()).toBe(false);
    time = 21_000;
    expect(gate.ready()).toBe(true);
  });
});
