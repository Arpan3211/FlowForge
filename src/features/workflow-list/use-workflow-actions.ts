"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { useRepository } from "@/data/repository-provider";
import { copyName } from "@/domain/workflow/naming";
import { MAX_FILE_BYTES, parseWorkflowFile, serializeWorkflow } from "@/domain/workflow/transfer";
import { countSamples } from "@/domain/workflow/versions";
import type { WorkflowSummary } from "@/domain/workflow/types";
import { downloadTextFile, leftOut, toFileName } from "@/lib/download";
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

    /** Why the text cannot be imported, or the workflow it holds. */
    const readWorkflow = (text: string) =>
      new Blob([text]).size > MAX_FILE_BYTES
        ? ({ ok: false, error: "It is larger than 5 MB." } as const)
        : parseWorkflowFile(text, nodeRegistry);

    async function add(failure: string, text: string): Promise<boolean> {
      return run(failure, async () => {
        const result = readWorkflow(text);
        if (!result.ok) throw new Error(result.error);
        await repository.create(result.workflow);
        return `Imported “${result.workflow.name}”`;
      });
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

      /** How many sample outputs the draft holds, or null if it cannot be read. */
      countSampleOutputs: async ({ id }: WorkflowSummary) => {
        try {
          return countSamples((await repository.get(id)).draft.graph);
        } catch (error) {
          toast.error("Could not export the workflow", { description: message(error) });
          return null;
        }
      },

      exportFile: ({ id, name }: WorkflowSummary, includeSamples: boolean) =>
        run("Could not export the workflow", async () => {
          const { draft } = await repository.get(id);
          const { text, removed, samples } = serializeWorkflow(
            { name, graph: draft.graph },
            new Date().toISOString(),
            nodeRegistry,
            { includeSamples },
          );
          downloadTextFile(toFileName(name), text);
          return `Exported “${name}”${leftOut(removed, samples)}`;
        }),

      importFile: async (file: File) => {
        const failure = `Could not import ${file.name}`;
        // Checked before reading, so a huge file is never loaded.
        if (file.size > MAX_FILE_BYTES) {
          toast.error(failure, { description: "It is larger than 5 MB." });
          return false;
        }
        return add(failure, await file.text());
      },

      /** Like a file, but a refusal is returned for the dialog to show. */
      importText: async (text: string) => {
        const result = readWorkflow(text);
        if (!result.ok) return result.error;
        return (await add("Could not import the workflow", text)) ? null : "It could not be saved.";
      },
    };
  }, [repository, refresh]);
}

export type WorkflowActions = ReturnType<typeof useWorkflowActions>;
