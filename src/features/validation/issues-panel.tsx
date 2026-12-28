"use client";

import { useReactFlow } from "@xyflow/react";
import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useEditor, useEditorStore } from "@/features/editor/store-context";
import type { Issue } from "@/domain/workflow/validation";
import { issuesOf, plural } from "./issues";

export function IssuesPanel({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const store = useEditorStore();
  const flow = useReactFlow();
  // The same graph gives the same array, so dragging and selecting are ignored.
  const issues = useEditor((state) => issuesOf(state.graph).all);
  const errors = issues.filter((issue) => issue.severity === "error").length;
  const warnings = issues.length - errors;

  const show = (issue: Issue) => {
    if (!issue.nodeId) return;
    store.getState().focusField(issue.nodeId, issue.path);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    void flow.fitView({ nodes: [{ id: issue.nodeId }], maxZoom: 1, duration: still ? 0 : 200 });
  };
  const Chevron = open ? ChevronDown : ChevronUp;

  return (
    <section aria-label="Issues" className="border-t text-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {errors > 0 ? (
          <CircleAlert aria-hidden className="size-4 text-destructive" />
        ) : warnings > 0 ? (
          <TriangleAlert aria-hidden className="size-4 text-amber-600 dark:text-amber-400" />
        ) : (
          <CircleCheck aria-hidden className="size-4 text-muted-foreground" />
        )}
        <span>
          {issues.length === 0
            ? "No issues"
            : `${plural(errors, "error")}, ${plural(warnings, "warning")}`}
        </span>
        <Chevron aria-hidden className="ml-auto size-4" />
      </button>
      {open && issues.length > 0 && (
        <IssueList issues={issues} onShow={show} />
      )}
    </section>
  );
}

function IssueList({ issues, onShow }: { issues: Issue[]; onShow: (issue: Issue) => void }) {
  const nodes = useEditor((state) => state.graph.nodes);
  const sorted = [...issues].sort((a, b) => a.severity.localeCompare(b.severity));

  return (
    <ul className="max-h-40 overflow-y-auto border-t p-1">
      {sorted.map((issue, index) => {
        const name = issue.nodeId ? nodes[issue.nodeId]?.name : "Workflow";
        const setting = issue.path?.filter((part) => typeof part === "string").join(" ");
        return (
          <li key={index}>
            <button
              type="button"
              onClick={() => onShow(issue)}
              className="flex w-full gap-2 rounded px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="w-16 shrink-0 font-medium">
                {issue.severity === "error" ? "Error" : "Warning"}
              </span>
              <span>
                {name}
                {setting && ` (${setting})`}: {issue.message}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
