import { CloudOff } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { RunHandle } from "@/features/run/use-run";

/** Shown while the latest run is missing from history. The run is unaffected. */
export function UnsavedBar({ run }: { run: RunHandle }) {
  const unsaved = useStore(run.progress, (state) => state.unsaved);
  if (!unsaved) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-sm">
      <CloudOff aria-hidden className="size-4 text-destructive" />
      <p>
        This run is not saved to history. It will be lost if you leave the page or start another.
      </p>
      <Button size="sm" variant="outline" onClick={run.save}>
        Retry save
      </Button>
    </div>
  );
}
