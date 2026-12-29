"use client";

import { ClipboardPaste, Plus } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { DeleteDialog } from "@/components/delete-dialog";
import { ExportDialog } from "@/components/export-dialog";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useInAccount } from "@/data/repository-provider";
import { DemoButton } from "@/features/demo/demo-button";
import { filterByName } from "@/domain/workflow/search";
import type { WorkflowSummary } from "@/domain/workflow/types";
import { ImportButton } from "./import-button";
import { ListSkeleton } from "./list-states";
import { NameDialog } from "./name-dialog";
import { PasteDialog } from "./paste-dialog";
import { useWorkflowActions } from "./use-workflow-actions";
import { useWorkflowList } from "./use-workflow-list";
import { WorkflowRow, type RowAction } from "./workflow-row";

type OpenDialog =
  | { type: "create" | "paste" }
  | { type: "rename" | "delete"; workflow: WorkflowSummary }
  | { type: "export"; workflow: WorkflowSummary; samples: number }
  | null;

interface Props {
  account?: ReactNode;
  /** Shown under the heading; `refresh` reloads the list. */
  status?: (refresh: () => void) => ReactNode;
}

export function WorkflowList({ account, status }: Props) {
  const { state, refresh } = useWorkflowList();
  const inAccount = useInAccount();
  const actions = useWorkflowActions(refresh);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);

  const onRowAction = useCallback(
    (action: RowAction, workflow: WorkflowSummary, trigger: HTMLElement | null) => {
      returnFocus.current = trigger;
      if (action === "duplicate") void actions.duplicate(workflow);
      else if (action === "export") {
        // Ask only when there is something to ask about.
        void actions.countSampleOutputs(workflow).then((samples) => {
          if (samples === 0) void actions.exportFile(workflow, false);
          else if (samples) setDialog({ type: "export", workflow, samples });
        });
      }
      else setDialog({ type: action, workflow });
    },
    [actions],
  );

  const openCreate = () => {
    returnFocus.current = newButton.current;
    setDialog({ type: "create" });
  };
  const closeDialog = () => setDialog(null);
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    // The row that opened the dialog may have been deleted.
    const target = returnFocus.current?.isConnected ? returnFocus.current : newButton.current;
    target?.focus();
  };

  const items = state.status === "ready" ? state.items : [];
  const visible = filterByName(items, query);
  const importButton = <ImportButton onFile={(file) => void actions.importFile(file)} />;

  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
        <div className="flex gap-2">
          {account}
          {items.length > 0 && <DemoButton />}
          {importButton}
          <Button
            variant="outline"
            onClick={(event) => {
              returnFocus.current = event.currentTarget;
              setDialog({ type: "paste" });
            }}
          >
            <ClipboardPaste /> Paste JSON
          </Button>
          <Button ref={newButton} onClick={openCreate}>
            <Plus /> New workflow
          </Button>
        </div>
      </header>

      {status?.(() => void refresh())}

      {state.status === "loading" && <ListSkeleton />}

      {state.status === "error" && (
        <ListMessage
          title="Could not load your workflows"
          description={
            inAccount
              ? "Your account could not be reached."
              : "Browser storage is unavailable. Private browsing or blocked site data can cause this."
          }
        >
          <Button variant="outline" onClick={() => void refresh()}>
            Try again
          </Button>
        </ListMessage>
      )}

      {state.status === "ready" && items.length === 0 && (
        <ListMessage
          title="No workflows yet"
          description="Create one, import or paste JSON exported from FlowForge, or try the demo."
        >
          <DemoButton />
        </ListMessage>
      )}

      {items.length > 0 && (
        <section aria-label="Your workflows" className="grid gap-3">
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search workflows"
            aria-label="Search workflows"
          />
          <p role="status" className="sr-only">
            {query ? `${visible.length} of ${items.length} workflows match` : ""}
          </p>
          {visible.length === 0 ? (
            <ListMessage title="No matches" description={`Nothing is named like “${query}”.`}>
              <Button variant="outline" onClick={() => setQuery("")}>
                Clear search
              </Button>
            </ListMessage>
          ) : (
            <ul className="divide-y rounded-xl border">
              {visible.map((workflow) => (
                <WorkflowRow key={workflow.id} workflow={workflow} onAction={onRowAction} />
              ))}
            </ul>
          )}
        </section>
      )}

      <footer className="text-sm text-muted-foreground">
        {inAccount ? "Saved to your account." : "Everything stays in this browser."} Runs are simulated: HTTP, Email and Webhook nodes return
        mock responses that you edit, and never call a real service.
      </footer>

      {dialog?.type === "create" && (
        <NameDialog
          title="New workflow"
          submitLabel="Create"
          initialName=""
          onSubmit={actions.create}
          onClose={closeDialog}
          onCloseAutoFocus={restoreFocus}
        />
      )}
      {dialog?.type === "paste" && (
        <PasteDialog
          onSubmit={actions.importText}
          onClose={closeDialog}
          onCloseAutoFocus={restoreFocus}
        />
      )}
      {dialog?.type === "rename" && (
        <NameDialog
          title="Rename workflow"
          submitLabel="Rename"
          initialName={dialog.workflow.name}
          onSubmit={(name) => actions.rename(dialog.workflow.id, name)}
          onClose={closeDialog}
          onCloseAutoFocus={restoreFocus}
        />
      )}
      {dialog?.type === "export" && (
        <ExportDialog
          name={dialog.workflow.name}
          samples={dialog.samples}
          onExport={(include) => void actions.exportFile(dialog.workflow, include)}
          onClose={closeDialog}
          onCloseAutoFocus={restoreFocus}
        />
      )}
      {dialog?.type === "delete" && (
        <DeleteDialog
          name={dialog.workflow.name}
          onConfirm={() => void actions.remove(dialog.workflow)}
          onClose={closeDialog}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </main>
  );
}
