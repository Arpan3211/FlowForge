"use client";

import { Play } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useRepository } from "@/data/repository-provider";
import { DEFAULT_RUN_TIMEOUT_MS } from "@/domain/simulator/engine";
import type { ForcedFailure, RunSource } from "@/domain/simulator/types";
import type { NodeId, Version, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { validateWorkflow } from "@/domain/workflow/validation";
import { useEditorStore } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import type { RunRequest } from "./use-run";

const FAILURES: Record<string, ForcedFailure | undefined> = {
  none: undefined,
  once: { kind: "error", attempts: 1 },
  always: { kind: "error", attempts: Number.MAX_SAFE_INTEGER },
  timeout: { kind: "timeout", attempts: Number.MAX_SAFE_INTEGER },
};

interface Props {
  workflowId: string;
  disabled: boolean;
  onStart: (request: RunRequest) => void;
}

export function RunDialog({ workflowId, disabled, onStart }: Props) {
  const repository = useRepository();
  const store = useEditorStore();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  /** The graph on screen when the dialog opened, for listing its nodes. */
  const [draft, setDraft] = useState<WorkflowGraph | null>(null);
  const [which, setWhich] = useState("draft");

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setDraft(store.getState().graph);
    setWhich("draft");
    repository.listVersions(workflowId).then(
      (entries) => setVersions(entries.filter((entry) => !entry.damaged)),
      () => toast.error("Could not read the published versions"),
    );
  };

  const version = versions.find((item) => String(item.version) === which);
  const graph = version?.graph ?? draft;
  const nodes = Object.values(graph?.nodes ?? {}) as WorkflowNode[];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const { graph: screen, unwritten } = store.getState();
    const target = version?.graph ?? screen;
    const source: RunSource = version
      ? { kind: "version", version: version.version }
      : { kind: "draft" };

    const [pending] = version ? [] : unwritten.values();
    const errors = validateWorkflow(target, nodeRegistry).filter((i) => i.severity === "error");
    if (pending || errors.length > 0) {
      toast.error(pending ? `${pending}. Fix it first.` : "Fix the errors before running.");
      setOpen(false);
      return;
    }

    const forced = new Map(
      nodes.flatMap((node): [NodeId, ForcedFailure][] => {
        const failure = FAILURES[String(data.get(`force-${node.id}`))];
        return failure ? [[node.id, failure]] : [];
      }),
    );
    const seconds = Number(data.get("limit"));
    onStart({ graph: target, source, forced, timeoutMs: seconds * 1000 });
    setOpen(false);
  };

  const control = "rounded-lg border border-input bg-transparent px-2 py-1 text-sm";

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <Play /> Run
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Run workflow (simulated)</DialogTitle>
          <DialogDescription>
            Nothing is sent. HTTP, Email and Webhook nodes return your mock responses.
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Run results mask values that look secret, but only on a best-effort basis. Do not use real
          secrets.
        </p>
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1 text-sm">
            What to run
            <select className={control} value={which} onChange={(e) => setWhich(e.target.value)}>
              <option value="draft" className="bg-popover">
                Draft, as on screen
              </option>
              {versions.map((item) => (
                <option key={item.version} value={item.version} className="bg-popover">
                  Published version {item.version}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Time limit (seconds)
            <input
              name="limit"
              type="number"
              min={1}
              max={3600}
              required
              defaultValue={DEFAULT_RUN_TIMEOUT_MS / 1000}
              className={control}
            />
          </label>
          <details className="text-sm">
            <summary className="cursor-pointer">Force failures (this run only)</summary>
            <ul className="mt-2 grid max-h-48 gap-1 overflow-y-auto">
              {nodes.map((node) => (
                <li key={node.id}>
                  <label className="flex items-center justify-between gap-2">
                    <span className="truncate">{node.name}</span>
                    <select name={`force-${node.id}`} className={control} defaultValue="none">
                      <option value="none" className="bg-popover">Behaves normally</option>
                      <option value="once" className="bg-popover">Fails first attempt</option>
                      <option value="always" className="bg-popover">Fails every attempt</option>
                      <option value="timeout" className="bg-popover">Times out</option>
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          </details>
          <DialogFooter>
            <Button type="submit">Start run</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
