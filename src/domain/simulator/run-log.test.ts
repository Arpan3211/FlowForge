import { describe, expect, it } from "vitest";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { NodeId } from "@/domain/workflow/types";
import { CHECKPOINT_EVERY, createRunLog } from "./run-log";
import type { RunEvent, RunEventBody } from "./types";

const ids = Array.from({ length: 150 }, (_, i) => `n${i}`);
const id = (i: number) => `n${i}` as NodeId;

/** Each node in turn starts, attempts and succeeds: 3 events per node. */
function events(): RunEvent[] {
  const bodies: RunEventBody[] = [
    { type: "runStarted", source: { kind: "draft" }, graph: graphOf(ids) },
    ...ids.flatMap((_, i): RunEventBody[] => [
      { type: "nodeStarted", nodeId: id(i), input: {} },
      { type: "attemptStarted", nodeId: id(i), attempt: 1 },
      { type: "nodeSucceeded", nodeId: id(i), attempt: 1, output: { i } },
    ]),
    { type: "runFinished", status: "succeeded" },
  ];
  return bodies.map((body, seq) => ({ ...body, seq, at: seq }));
}

describe("run log", () => {
  it("shows any position", () => {
    const log = createRunLog(events());
    expect(log.stateAt(0).nodes.get(id(0))?.status).toBe("pending");
    expect(log.stateAt(3).nodes.get(id(0))?.status).toBe("running");
    expect(log.stateAt(4).nodes.get(id(0))).toMatchObject({ status: "succeeded", output: { i: 0 } });
    expect(log.end().status).toBe("succeeded");
  });

  it("keeps unchanged node state referentially equal", () => {
    const log = createRunLog(events());
    const at = log.stateAt(200);
    const next = log.stateAt(201);
    const changed = [...next.nodes].filter(([key, state]) => at.nodes.get(key) !== state);
    expect(changed).toHaveLength(1);

    // The same objects again after scrubbing far away and back.
    const first = at.nodes.get(id(10));
    log.stateAt(5);
    log.stateAt(440);
    expect(log.stateAt(200).nodes.get(id(10))).toBe(first);
    expect(log.end().nodes.get(id(10))).toBe(first);
  });

  it("starts from a checkpoint, never from the beginning", () => {
    const log = createRunLog(events());
    log.stateAt(437);
    expect(log.lastApplied()).toBe(437 % CHECKPOINT_EVERY);
    // Backwards.
    log.stateAt(230);
    expect(log.lastApplied()).toBe(30);
    // Stepping forward applies only what is new.
    log.stateAt(231);
    expect(log.lastApplied()).toBe(1);
  });

  it("gives the same answer while events are still arriving", () => {
    const all = events();
    const live = createRunLog();
    all.forEach((event, index) => {
      live.append(event);
      if (index % 37 === 0) live.end();
    });
    expect(live.stateAt(301)).toEqual(createRunLog(all).stateAt(301));
  });

  it("marks what never finished as interrupted, only at the end", () => {
    const log = createRunLog(events().slice(0, 3));
    log.interrupt();
    expect(log.end()).toMatchObject({ status: "interrupted" });
    expect(log.end().nodes.get(id(0))?.status).toBe("interrupted");
    expect(log.stateAt(2).nodes.get(id(0))?.status).toBe("running");
    expect(log.end()).toBe(log.end());
  });
});
