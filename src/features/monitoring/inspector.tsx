"use client";

import { ArrowLeft } from "lucide-react";
import { memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { VirtualList } from "@/components/virtual-list";
import type { NodeRunState } from "@/domain/simulator/run-log";
import type { Json, NodeId, WorkflowNode } from "@/domain/workflow/types";
import { useEditor, useEditorStore } from "@/features/editor/store-context";
import { RunViewContext } from "./run-view-context";
import { StatusLabel } from "./status-badge";

const MAX_SHOWN = 10_000;

const REASONS = {
  upstreamFailed: "An earlier node failed.",
  branchNotTaken: "It is on a branch that was not taken.",
  unreachable: "The trigger does not lead here.",
  runStopped: "The run stopped before reaching it.",
  cancelled: "The run was cancelled.",
  runTimedOut: "The run reached its time limit.",
} as const;

function useNodeRun(id: NodeId): NodeRunState | undefined {
  return useStore(useContext(RunViewContext)!, (state) => state.nodes.get(id));
}

function Data({ title, value }: { title: string; value: Json | undefined }) {
  if (value === undefined) return null;
  const text = JSON.stringify(value, null, 2);
  return (
    <section>
      <h3 className="text-xs font-medium">{title}</h3>
      {/* Focusable, so that long values can be scrolled from the keyboard. */}
      <pre
        tabIndex={0}
        aria-label={title}
        className="max-h-48 overflow-auto rounded-lg border p-2 font-mono text-xs break-all whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}\n… shortened` : text}
      </pre>
    </section>
  );
}

function Detail({ node }: { node: WorkflowNode }) {
  const run = useNodeRun(node.id);
  const store = useEditorStore();
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Only when the row that opened this is gone; a click on a card keeps focus.
    if (document.activeElement === document.body) back.current?.focus();
  }, []);
  if (!run) return null;

  return (
    <div className="grid gap-3">
      <Button
        ref={back}
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={() => store.getState().clearSelection()}
      >
        <ArrowLeft /> All nodes
      </Button>
      <header>
        <h2 className="font-medium">{node.name}</h2>
        <StatusLabel status={run.status} />
        {run.reason && <p className="text-xs text-muted-foreground">{REASONS[run.reason]}</p>}
        {run.reused && (
          <p className="text-xs text-muted-foreground">
            Output kept from the run being retried. It did not run again.
          </p>
        )}
      </header>
      {run.error && (
        <p role="alert" className="text-destructive">
          {run.error.code}: {run.error.message}
        </p>
      )}
      {run.attempts.length > 0 && (
        <section>
          <h3 className="text-xs font-medium">Attempts</h3>
          <ol className="grid gap-1">
            {run.attempts.map((attempt) => (
              <li key={attempt.number} className="rounded-lg border p-2 text-xs">
                Attempt {attempt.number}: {attempt.status}
                {attempt.endedAt !== undefined && ` after ${attempt.endedAt - attempt.startedAt} ms`}
                {attempt.error && (
                  <p className="text-destructive">
                    {attempt.error.code}: {attempt.error.message}
                  </p>
                )}
                {attempt.retryInMs !== undefined && <p>Retried after {attempt.retryInMs} ms.</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <Data title="Input" value={run.input} />
      <Data title="Output" value={run.output} />
      <Data title="Request (not sent)" value={run.request} />
    </div>
  );
}

const Row = memo(function Row({ id, name, tabIndex }: RowProps) {
  const store = useEditorStore();
  const status = useNodeRun(id)?.status ?? "pending";
  const select = () => {
    store.getState().clearSelection();
    store.getState().onNodesChange([{ id, type: "select", selected: true }]);
  };
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={select}
      className="flex size-full items-center justify-between gap-2 rounded px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <span className="truncate">{name}</span>
      <span className="shrink-0 text-xs">
        <StatusLabel status={status} />
      </span>
    </button>
  );
});

interface RowProps {
  id: NodeId;
  name: string;
  tabIndex: 0 | -1;
}

const ROW_HEIGHT = 32;

/** Input, output and errors of the selected node, or the list of nodes. */
export const Inspector = memo(function Inspector() {
  const graph = useEditor((state) => state.graph);
  const selected = useEditor((state) =>
    state.selectedNodes.size === 1 ? [...state.selectedNodes][0] : undefined,
  );
  const node = selected ? graph.nodes[selected] : undefined;
  const nodes = useMemo(() => Object.values(graph.nodes) as WorkflowNode[], [graph]);
  /** The node last looked at, to return focus to its row. */
  const [last, setLast] = useState<NodeId>();
  if (node && node.id !== last) setLast(node.id);

  return (
    <aside aria-label="Run details" className="flex w-80 shrink-0 flex-col border-l text-sm">
      <p className="p-3 text-xs text-muted-foreground">
        Values that look secret are masked, on a best-effort basis. Do not use real secrets.
      </p>
      {node ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <Detail key={node.id} node={node} />
        </div>
      ) : (
        <VirtualList
          label="Nodes in this run"
          items={nodes}
          rowHeight={ROW_HEIGHT}
          keyOf={(item) => item.id}
          initialKey={last}
        >
          {(item, tabIndex) => <Row id={item.id} name={item.name} tabIndex={tabIndex} />}
        </VirtualList>
      )}
    </aside>
  );
});
