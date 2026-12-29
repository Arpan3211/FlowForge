import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useInAccount } from "@/data/repository-provider";
import { MAX_HISTORY_SIZE, MAX_RUNS, type RunMeta } from "@/domain/simulator/history";
import { statusWords } from "@/features/run/run-status";
import { sourceLabel } from "@/features/run/use-run";

interface Props {
  runs: RunMeta[];
  selected: string | undefined;
  /** The run still being made, which cannot be deleted. */
  busy: string | undefined;
  onSelect: (id: string) => void;
  onDelete: (run: RunMeta) => void;
  onDeleteAll: () => void;
}

export function HistoryList({ runs, selected, busy, onSelect, onDelete, onDeleteAll }: Props) {
  const inAccount = useInAccount();
  return (
    <nav aria-label="Run history" className="flex w-60 shrink-0 flex-col border-r">
      {runs.length === 0 && <p className="p-3 text-sm text-muted-foreground">No runs yet.</p>}
      <ul className="min-h-0 flex-1 overflow-y-auto p-1">
        {runs.map((run) => {
          const when = new Date(run.startedAt).toLocaleTimeString();
          return (
            <li key={run.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-current={run.id === selected ? "true" : undefined}
                onClick={() => onSelect(run.id)}
                className="min-w-0 flex-1 rounded px-2 py-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 aria-current:bg-accent"
              >
                <span className="block truncate font-medium">
                  {sourceLabel(run.source)}
                  {run.retryOf && " (retry)"}
                </span>
                <span className="block text-xs text-muted-foreground [[aria-current]>&]:text-foreground">
                  {when}, {statusWords(run.status)}
                </span>
                {run.note && <span className="block text-xs">{run.note}</span>}
              </button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete run from ${when}`}
                disabled={run.id === busy}
                onClick={() => onDelete(run)}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2 border-t p-2">
        <Button
          size="sm"
          variant="outline"
          disabled={runs.length === 0 || busy !== undefined}
          onClick={onDeleteAll}
        >
          Delete all runs
        </Button>
        <p className="text-xs text-muted-foreground">
          {inAccount
            ? `Keeps the newest ${MAX_RUNS} runs in your account. The oldest go first.`
            : `Keeps the newest ${MAX_RUNS} runs, up to about ${MAX_HISTORY_SIZE / 1_000_000} MB, in this browser.`}
        </p>
      </div>
    </nav>
  );
}
