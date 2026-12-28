import { describe, expect, it } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { graphOf, testCatalog } from "@/domain/workflow/test-fixtures";
import type { WorkflowGraph } from "@/domain/workflow/types";
import { publishDraft } from "./publish";

/** A lone manual trigger, which is valid. */
function valid(): WorkflowGraph {
  const graph = graphOf(["a"]);
  Object.values(graph.nodes)[0]!.type = "manual_trigger";
  return graph;
}

async function setup(graph = valid()) {
  const repository = new MemoryWorkflowRepository();
  const { summary } = await repository.create({ name: "Flow", graph });
  const screen = { graph, unwritten: new Map<string, string>() };
  const publish = (settle: () => Promise<number | null> = async () => 1) =>
    publishDraft({
      repository,
      catalog: testCatalog,
      workflowId: summary.id,
      screen: () => screen,
      settle,
    });
  const versions = () => repository.listVersions(summary.id);
  return { repository, id: summary.id, screen, publish, versions };
}

describe("publishDraft", () => {
  it("publishes a valid, saved draft", async () => {
    const { publish, versions } = await setup();
    expect(await publish()).toMatchObject({ ok: true, version: { version: 1 } });
    expect(await versions()).toHaveLength(1);
  });

  it("refuses errors", async () => {
    const { publish, versions } = await setup(graphOf(["a"]));
    expect(await publish()).toMatchObject({ reason: "invalid" });
    expect(await versions()).toEqual([]);
  });

  it("refuses while something on screen is not in the graph", async () => {
    const { publish, screen } = await setup();
    screen.unwritten.set("form:a", "The name of “A” is not saved");
    expect(await publish()).toMatchObject({ reason: "unwritten" });
  });

  it("refuses when the draft cannot be saved", async () => {
    const { publish } = await setup();
    expect(await publish(async () => null)).toMatchObject({ reason: "unsaved" });
  });

  it("refuses when the screen changed during the save", async () => {
    const { publish, screen } = await setup();
    const result = await publish(async () => {
      screen.graph = valid();
      return 1;
    });
    expect(result).toMatchObject({ reason: "unsaved" });
  });

  it("refuses when another writer got there first", async () => {
    const { repository, id, publish, versions } = await setup();
    await repository.saveDraft(id, 1, graphOf([]));
    expect(await publish()).toMatchObject({ reason: "conflict" });
    expect(await versions()).toEqual([]);
  });
});
