import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { graphOf } from "@/domain/workflow/test-fixtures";
import { MemoryWorkflowRepository } from "../memory/memory-repository";
import { RevisionConflictError, ServerUnavailableError } from "../repository";
import { AccountRepository, type RemoteRepository } from "./account-repository";
import type { Locks } from "./locks";
import { Outbox } from "./outbox";

/** A server that can be taken offline, or lose its answer to a save. */
class FakeServer extends MemoryWorkflowRepository implements RemoteRepository {
  online = true;
  loseAnswer = false;

  private check() {
    if (!this.online) throw new ServerUnavailableError("offline");
  }
  override async get(id: string) {
    this.check();
    return super.get(id);
  }
  override async saveDraft(...args: Parameters<MemoryWorkflowRepository["saveDraft"]>) {
    this.check();
    const draft = await super.saveDraft(...args);
    if (this.loseAnswer) {
      this.loseAnswer = false;
      // What the client's retry then meets.
      return super.saveDraft(...args);
    }
    return draft;
  }
  async importWorkflow() {
    return { created: true };
  }
}

/** Locks within one test, standing in for the browser's across tabs. */
function fakeLocks(): Locks {
  const held = new Set<string>();
  return {
    async hold(name) {
      held.add(name);
      return () => held.delete(name);
    },
    async ifFree(name, work) {
      if (held.has(name)) return false;
      await work();
      return true;
    },
  };
}

async function setup() {
  const server = new FakeServer();
  const outbox = new Outbox(crypto.randomUUID());
  const locks = fakeLocks();
  const forUser = (id: string) => new AccountRepository(id, server, outbox, locks);
  const ada = forUser("ada");
  const { summary } = await ada.create({ name: "Flow" });
  const id = summary.id;
  /** An editor that made one edit and was then closed. */
  const editAndLeave = async (graph = graphOf(["a"]), base = 1) => {
    const session = ada.account.openDraft(id, "Flow");
    await session.keep(graph, base);
    session.close();
    await new Promise((resolve) => setTimeout(resolve));
  };
  const onServer = async () => (await server.get(id)).draft;
  return { server, outbox, ada, forUser, id, editAndLeave, onServer };
}

describe("unsent drafts", () => {
  it("are sent once the server is back", async () => {
    const { server, ada, editAndLeave, onServer } = await setup();
    server.online = false;
    await editAndLeave();

    expect(await ada.account.sendUnsent()).toEqual([]);
    expect(await ada.account.countUnsent()).toBe(1);

    server.online = true;
    expect(await ada.account.sendUnsent()).toEqual([]);
    expect(await ada.account.countUnsent()).toBe(0);
    expect((await onServer()).graph).toEqual(graphOf(["a"]));
  });

  it("are never sent over a newer draft, and can be kept as a copy", async () => {
    const { server, ada, id, editAndLeave, onServer } = await setup();
    await editAndLeave(graphOf(["mine"]));
    await server.saveDraft(id, 1, graphOf(["theirs"]));

    const [conflict] = await ada.account.sendUnsent();
    expect(conflict).toMatchObject({ workflowId: id, deleted: false });
    expect((await onServer()).graph).toEqual(graphOf(["theirs"]));

    const copy = await ada.account.keepAsCopy(conflict!.id);
    expect(copy.summary.name).toBe("Flow (copy)");
    expect(copy.draft.graph).toEqual(graphOf(["mine"]));
    expect(await ada.account.countUnsent()).toBe(0);
  });

  it("are not touched while their editor is open", async () => {
    const { ada, id, onServer } = await setup();
    const session = ada.account.openDraft(id, "Flow");
    await session.keep(graphOf(["a"]), 1);

    await ada.account.sendUnsent();
    expect((await onServer()).revision).toBe(1);
    expect(await ada.account.countUnsent()).toBe(1);
  });

  it("are kept apart for two editors of one workflow", async () => {
    const { ada, id } = await setup();
    await ada.account.openDraft(id, "Flow").keep(graphOf(["left"]), 1);
    await ada.account.openDraft(id, "Flow").keep(graphOf(["right"]), 1);

    expect(await ada.account.countUnsent()).toBe(2);
  });

  it("are invisible to, and never sent by, another account", async () => {
    const { server, forUser, editAndLeave, onServer, ada } = await setup();
    server.online = false;
    await editAndLeave();
    server.online = true;

    const bob = forUser("bob");
    expect(await bob.account.countUnsent()).toBe(0);
    expect(await bob.account.sendUnsent()).toEqual([]);
    await bob.account.discardAllUnsent();
    expect((await onServer()).revision).toBe(1);
    expect(await ada.account.countUnsent()).toBe(1);
  });

  it("go when their workflow is deleted", async () => {
    const { ada, id, editAndLeave } = await setup();
    await editAndLeave();
    await ada.delete(id);
    expect(await ada.account.countUnsent()).toBe(0);
  });
});

describe("saving to an account", () => {
  it("treats a save whose answer was lost as saved", async () => {
    const { server, ada, id } = await setup();
    server.loseAnswer = true;
    await expect(ada.saveDraft(id, 1, graphOf(["a"]))).resolves.toMatchObject({ revision: 2 });
  });

  it("still reports a real conflict", async () => {
    const { server, ada, id } = await setup();
    await server.saveDraft(id, 1, graphOf(["theirs"]));
    await expect(ada.saveDraft(id, 1, graphOf(["mine"]))).rejects.toThrow(RevisionConflictError);
  });
});
