"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { Activity, ArrowLeft, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ExportDialog } from "@/components/export-dialog";
import { useRepository } from "@/data/repository-provider";
import { DEFAULT_NODE_SIZE, freePosition } from "@/domain/workflow/layout";
import { copyName } from "@/domain/workflow/naming";
import { serializeWorkflow } from "@/domain/workflow/transfer";
import type { Workflow } from "@/domain/workflow/types";
import { countSamples } from "@/domain/workflow/versions";
import { ConfigPanel } from "@/features/config-panel/config-panel";
import { HistoryDialog } from "@/features/publishing/history-dialog";
import { publishDraft } from "@/features/publishing/publish";
import { RunDialog } from "@/features/run/run-dialog";
import { Monitor } from "@/features/monitoring/monitor";
import { RunStatusBar } from "@/features/run/run-status";
import { useRun, type RunHandle, type RunRequest } from "@/features/run/use-run";
import { IssuesPanel } from "@/features/validation/issues-panel";
import { downloadTextFile, leftOut, toFileName } from "@/lib/download";
import type { NodeDefinition } from "@/nodes/definition";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";
import { Canvas } from "./canvas";
import { EmptyCanvasHint } from "./empty-canvas-hint";
import { Palette } from "./palette";
import { SaveStatusBadge } from "./save-status";
import { createEditorStore } from "./store";
import { EditorStoreContext, useEditorStore } from "./store-context";
import { Toolbar } from "./toolbar";
import { useAutosave } from "./use-autosave";
import { useShortcuts } from "./use-shortcuts";

export function Workspace({ workflow }: { workflow: Workflow }) {
  const [store] = useState(() =>
    createEditorStore({ graph: workflow.draft.graph, catalog: nodeRegistry }),
  );
  return (
    <EditorStoreContext value={store}>
      <ReactFlowProvider>
        <EditorLayout workflow={workflow} />
      </ReactFlowProvider>
    </EditorStoreContext>
  );
}

function EditorLayout({ workflow }: { workflow: Workflow }) {
  const { id, name } = workflow.summary;
  const store = useEditorStore();
  const flow = useReactFlow();
  const canvas = useRef<HTMLDivElement>(null);
  const { status, flush, settle, markConflict, discard } = useAutosave(
    id,
    name,
    workflow.draft.revision,
  );
  const repository = useRepository();
  const router = useRouter();
  const [showIssues, setShowIssues] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const runner = useRun(id);
  const [view, setView] = useState<"edit" | "runs">("edit");
  /** A run opened from history; otherwise the current one is shown. */
  const [opened, setOpened] = useState<RunHandle | null>(null);
  const startRun = (request: RunRequest) => {
    runner.start(request);
    setOpened(null);
    setView("runs");
  };

  const publish = async () => {
    setPublishing(true);
    const result = await publishDraft({
      repository,
      catalog: nodeRegistry,
      workflowId: id,
      screen: () => store.getState(),
      settle,
    });
    setPublishing(false);
    if (result.ok) {
      toast.success(`Published version ${result.version.version}`);
      return;
    }
    if (result.reason === "invalid") setShowIssues(true);
    if (result.reason === "conflict") markConflict();
    toast.error(result.message);
  };

  const keepAsCopy = async () => {
    try {
      const names = (await repository.list()).map((item) => item.name);
      const { graph } = store.getState();
      const copy = await repository.create({ name: copyName(name, names), graph });
      await discard();
      toast.success(`Kept as “${copy.summary.name}”`);
      router.replace(`/workflows/${copy.summary.id}`);
    } catch {
      toast.error("Could not make a copy. Your changes are still on screen.");
    }
  };
  const discardMine = async () => {
    await discard();
    window.location.reload();
  };

  const autoLayout = useCallback(() => {
    store.getState().autoLayout();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => void flow.fitView({ maxZoom: 1, duration: still ? 0 : 200 }));
  }, [store, flow]);
  useShortcuts({ enabled: view === "edit", save: flush, autoLayout });

  const addAtCentre = useCallback(
    (definition: NodeDefinition) => {
      const box = canvas.current?.getBoundingClientRect();
      if (!box) return;
      const centre = flow.screenToFlowPosition({
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
      });
      const position = freePosition(store.getState().graph, {
        x: Math.round(centre.x - DEFAULT_NODE_SIZE.width / 2),
        y: Math.round(centre.y - DEFAULT_NODE_SIZE.height / 2),
      });
      store.getState().addNode(definition, nodeUi(definition.type).label, position);
    },
    [store, flow],
  );

  /** The sample output count while the export dialog is open. */
  const [exporting, setExporting] = useState<number | null>(null);
  const exportDraft = (includeSamples: boolean) => {
    const { graph } = store.getState();
    const exportedAt = new Date().toISOString();
    const { text, removed, samples } = serializeWorkflow(
      { name, graph },
      exportedAt,
      nodeRegistry,
      { includeSamples },
    );
    downloadTextFile(toFileName(name), text);
    if (removed || samples) toast.info(`Downloaded${leftOut(removed, samples)}`);
  };
  const download = () => {
    const samples = countSamples(store.getState().graph);
    if (samples) setExporting(samples);
    else exportDraft(false);
  };

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
        <Button asChild variant="ghost" size="icon">
          <Link href="/" aria-label="All workflows">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate font-semibold">{name}</h1>
        <SaveStatusBadge
          status={status}
          inAccount={Boolean(repository.account)}
          onRetry={flush}
          onDownload={download}
          onKeepCopy={() => void keepAsCopy()}
          onDiscard={() => void discardMine()}
        />
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {view === "edit" ? (
            <>
              <Toolbar onAutoLayout={autoLayout} />
              <HistoryDialog workflowId={id} canRestore={status !== "conflict"} />
              <Button variant="ghost" size="sm" onClick={() => setView("runs")}>
                <Activity /> Runs
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setView("edit")}>
              <ArrowLeft /> Back to editing
            </Button>
          )}
          <RunDialog workflowId={id} disabled={runner.running} onStart={startRun} />
          {view === "edit" && (
            <Button size="sm" disabled={publishing} onClick={() => void publish()}>
              <Upload /> Publish
            </Button>
          )}
        </div>
      </header>
      {view === "edit" ? (
        <div className="flex min-h-0 flex-1">
          <Palette onAdd={addAtCentre} />
          <div className="flex min-w-0 flex-1 flex-col">
            <div ref={canvas} className="relative min-h-0 flex-1">
              <Canvas />
              <EmptyCanvasHint />
            </div>
            <IssuesPanel open={showIssues} onToggle={() => setShowIssues((value) => !value)} />
          </div>
          <ConfigPanel />
        </div>
      ) : (
        <Monitor
          workflowId={id}
          current={runner.current}
          running={runner.running}
          saved={runner.saved}
          opened={opened}
          onOpen={setOpened}
          onRetry={startRun}
          onForget={runner.forget}
        />
      )}
      <RunStatusBar run={runner.current} running={runner.running} onCancel={runner.cancel} />
      {exporting !== null && (
        <ExportDialog
          name={name}
          samples={exporting}
          onExport={exportDraft}
          onClose={() => setExporting(null)}
          onCloseAutoFocus={() => {}}
        />
      )}
    </main>
  );
}
