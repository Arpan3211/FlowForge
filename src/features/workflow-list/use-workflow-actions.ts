"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { useRepository } from "@/data/repository-provider";
import { copyName } from "@/domain/workflow/naming";
import { MAX_FILE_BYTES, parseWorkflowFile, serializeWorkflow } from "@/domain/workflow/transfer";
import { countSamples } from "@/domain/workflow/versions";
import type { WorkflowSummary } from "@/domain/workflow/types";
import { downloadTextFile, toFileName } from "@/lib/download";
import { nodeRegistry } from "@/nodes/registry";

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

/** Each action reports its own failure and refreshes the list afterwards. */
export function useWorkflowActions(refresh: () => Promise<void>) {
  const repository = useRepository();

  return useMemo(() => {
    async function run(failure: string, action: () => Promise<string>): Promise<boolean> {
      try {
        toast.success(await action());
        return true;
      } catch (error) {
        toast.error(failure, { description: message(error) });
        return false;
      } finally {
        await refresh();
      }
    }

    return {
      create: (name: string) =>
        run("Could not create the workflow", async () => {
          await repository.create({ name });
          return `Created “${name}”`;
        }),

      rename: (id: string, name: string) =>
        run("Could not rename the workflow", async () => {
          await repository.rename(id, name);
          return `Renamed to “${name}”`;
        }),

      duplicate: ({ id, name }: WorkflowSummary) =>
        run("Could not duplicate the workflow", async () => {
          const [source, all] = await Promise.all([repository.get(id), repository.list()]);
          const copy = copyName(name, all.map((item) => item.name));
          await repository.create({ name: copy, graph: source.draft.graph });
          return `Created “${copy}”`;
        }),

      remove: ({ id, name }: WorkflowSummary) =>
        run("Could not delete the workflow", async () => {
          await repository.delete(id);
          return `Deleted “${name}”`;
        }),

      exportFile: ({ id, name }: WorkflowSummary) =>
        run("Could not export the workflow", async () => {
          const { draft } = await repository.get(id);
          const { text, removed } = serializeWorkflow(
            { name, graph: draft.graph },
            new Date().toISOString(),
            nodeRegistry,
          );
          downloadTextFile(toFileName(name), text);
          const notes = [
            removed && `without ${removed} sensitive header(s)`,
            countSamples(draft.graph) && `with sample output you edited`,
          ].filter(Boolean);
          return [`Exported “${name}”`, ...notes].join(", ").replace(", ", " ");
        }),

      importFile: (file: File) =>
        run(`Could not import ${file.name}`, async () => {
          if (file.size > MAX_FILE_BYTES) throw new Error("The file is larger than 5 MB.");
          const result = parseWorkflowFile(await file.text(), nodeRegistry);
          if (!result.ok) throw new Error(result.error);
          await repository.create(result.workflow);
          return `Imported “${result.workflow.name}”`;
        }),
    };
  }, [repository, refresh]);
}

export type WorkflowActions = ReturnType<typeof useWorkflowActions>;
