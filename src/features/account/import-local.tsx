"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useLocalRepository, useRepository } from "@/data/repository-provider";
import type { WorkflowSummary } from "@/domain/workflow/types";

interface Result {
  id: string;
  name: string;
  outcome: string;
  failed: boolean;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");

/** Copies workflows saved in this browser into the account. */
export function ImportLocal({ onImported }: { onImported: () => void }) {
  const local = useLocalRepository();
  const account = useRepository().account;
  const [items, setItems] = useState<WorkflowSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);

  useEffect(() => {
    let active = true;
    local.list().then(
      (found) => active && setItems(found),
      () => {},
    );
    return () => {
      active = false;
    };
  }, [local]);

  if (!account || items.length === 0) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const chosen = new Set(new FormData(event.currentTarget).getAll("workflow"));
    setBusy(true);
    const done: Result[] = [];
    // One at a time, so that each failure is reported against its workflow.
    for (const { id, name } of items.filter((item) => chosen.has(item.id))) {
      try {
        const { draft } = await local.get(id);
        const { created } = await account.importWorkflow({ name, graph: draft.graph, importKey: id });
        const outcome = created ? "Imported" : "Already in your account";
        done.push({ id, name, outcome, failed: false });
      } catch (error) {
        done.push({ id, name, outcome: reason(error), failed: true });
      }
    }
    setResults(done);
    setBusy(false);
    onImported();
  };

  const failures = results?.filter((result) => result.failed).length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setResults(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="link" size="sm" className="h-auto p-0">
          Import from this browser
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import into your account</DialogTitle>
          <DialogDescription>
            Drafts only: published versions and run history are not imported. The copies in this
            browser are kept. Importing again does not create duplicates.
          </DialogDescription>
        </DialogHeader>
        {results ? (
          <div className="grid gap-2 text-sm">
            <p role="status">
              {failures
                ? `${failures} of ${results.length} could not be imported.`
                : "All done."}
            </p>
            <ul className="grid max-h-60 gap-1 overflow-y-auto" aria-label="Import results">
              {results.map((result) => (
                <li key={result.id}>
                  <strong>{result.name}</strong>:{" "}
                  <span className={result.failed ? "text-destructive" : undefined}>
                    {result.outcome}
                  </span>
                </li>
              ))}
            </ul>
            <Button className="justify-self-end" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
            <fieldset className="grid max-h-60 gap-1 overflow-y-auto text-sm">
              <legend className="sr-only">Workflows to import</legend>
              {items.map((item) => (
                <label key={item.id} className="flex items-center gap-2">
                  <input type="checkbox" name="workflow" value={item.id} defaultChecked />
                  {item.name}
                </label>
              ))}
            </fieldset>
            <Button type="submit" className="justify-self-end" disabled={busy}>
              {busy ? "Importing…" : "Import"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
