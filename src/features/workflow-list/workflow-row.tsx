"use client";

import { Copy, Download, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { WorkflowSummary } from "@/domain/workflow/types";

export type RowAction = "rename" | "duplicate" | "export" | "delete";

interface Props {
  workflow: WorkflowSummary;
  /** `trigger` is where focus returns after a dialog closes. */
  onAction: (action: RowAction, workflow: WorkflowSummary, trigger: HTMLElement | null) => void;
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export const WorkflowRow = memo(function WorkflowRow({ workflow, onAction }: Props) {
  const { id, name, nodeCount, updatedAt } = workflow;
  const select = (action: RowAction) => () => {
    onAction(action, workflow, document.getElementById(`actions-${id}`));
  };

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <Link
          href={`/workflows/${id}`}
          className="block truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {name}
        </Link>
        <p className="text-sm text-muted-foreground">
          {workflow.damaged ? (
            <span className="text-destructive">Saved data is damaged</span>
          ) : (
            <>
              {nodeCount === 1 ? "1 node" : `${nodeCount} nodes`} · Updated{" "}
              <time dateTime={updatedAt}>{dateFormat.format(new Date(updatedAt))}</time>
            </>
          )}
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={`actions-${id}`}
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onSelect={select("rename")}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={select("duplicate")}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={select("export")}>
            <Download /> Export JSON
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={select("delete")}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
});
