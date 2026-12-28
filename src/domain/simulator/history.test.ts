import { describe, expect, it } from "vitest";
import { runsToPrune, type RunMeta } from "./history";

const run = (id: string, startedAt: number, size: number, status = "succeeded") =>
  ({ id, startedAt, size, status }) as RunMeta;

describe("runsToPrune", () => {
  it("removes the oldest until both limits are met", () => {
    const runs = [run("c", 3, 40), run("a", 1, 40), run("b", 2, 40)];
    expect(runsToPrune(runs, 2, 1000)).toEqual(["a"]);
    expect(runsToPrune(runs, 10, 50)).toEqual(["a", "b"]);
    expect(runsToPrune(runs, 10, 1000)).toEqual([]);
  });

  it("never removes a run in progress", () => {
    expect(runsToPrune([run("a", 1, 40, "running"), run("b", 2, 40)], 1, 1000)).toEqual(["b"]);
  });
});
