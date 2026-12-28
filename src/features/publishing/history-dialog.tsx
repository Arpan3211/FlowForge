"use client";

import { History } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useRepository } from "@/data/repository-provider";
import type { Version, VersionEntry } from "@/domain/workflow/types";
import { restoredGraph, sameAsVersion } from "@/domain/workflow/versions";
import { useEditorStore } from "@/features/editor/store-context";
import { plural } from "@/features/validation/issues";

interface Props {
  workflowId: string;
  /** False when the draft can no longer be saved. */
  canRestore: boolean;
}

export function HistoryDialog({ workflowId, canRestore }: Props) {
  const repository = useRepository();
  const store = useEditorStore();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<VersionEntry[] | "failed" | null>(null);
  /** A version waiting for the user to agree to lose unpublished changes. */
  const [asking, setAsking] = useState<Version | null>(null);

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setEntries(null);
    repository.listVersions(workflowId).then(setEntries, () => setEntries("failed"));
  };

  const restore = (version: Version) => {
    const { graph, restore } = store.getState();
    restore(restoredGraph(graph, version.graph));
    setAsking(null);
    setOpen(false);
    toast.success(`Version ${version.version} restored as the draft`, {
      description: "Undo brings the previous draft back until you leave the editor.",
    });
  };

  const choose = (version: Version) => {
    const { graph } = store.getState();
    // Nothing is lost if the draft is already one of the versions.
    const kept =
      Array.isArray(entries) &&
      entries.some((entry) => !entry.damaged && sameAsVersion(graph, entry.graph));
    if (kept) restore(version);
    else setAsking(version);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <History /> History
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Published versions cannot be changed. Restoring one copies it into the draft.
          </DialogDescription>
        </DialogHeader>
        {entries === null && <p role="status">Loading versions…</p>}
        {entries === "failed" && <p role="alert">Could not read the versions.</p>}
        {Array.isArray(entries) && entries.length === 0 && <p>Nothing has been published yet.</p>}
        {Array.isArray(entries) && entries.length > 0 && (
          <ul className="max-h-80 divide-y overflow-y-auto">
            {entries.map((entry) => (
              <li key={entry.version} className="flex items-center gap-2 py-2">
                <div className="mr-auto">
                  <p className="text-sm font-medium">Version {entry.version}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.damaged
                      ? "Damaged and cannot be read"
                      : `${new Date(entry.publishedAt).toLocaleString()} · ${plural(
                          Object.keys(entry.graph.nodes).length,
                          "node",
                        )}`}
                  </p>
                </div>
                {!entry.damaged && (
                  <>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        href={`/workflows/${workflowId}/versions/${entry.version}`}
                        aria-label={`View version ${entry.version}`}
                      >
                        View
                      </Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canRestore}
                      aria-label={`Restore version ${entry.version}`}
                      onClick={() => choose(entry)}
                    >
                      Restore
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
      {asking && (
        <AlertDialog open onOpenChange={(next) => !next && setAsking(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace unpublished changes?</AlertDialogTitle>
              <AlertDialogDescription>
                The draft has changes that no version holds. Restoring version {asking.version}{" "}
                replaces them.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep draft</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => restore(asking)}>
                Replace draft
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Dialog>
  );
}
