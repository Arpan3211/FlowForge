import { Button } from "@/components/ui/button";
import type { SaveStatus } from "./autosave";

const LABELS: Record<SaveStatus, string> = {
  saved: "Saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  error: "Could not save",
  conflict: "Changed in another tab",
};

interface Props {
  status: SaveStatus;
  onRetry: () => void;
  onDownload: () => void;
}

export function SaveStatusBadge({ status, onRetry, onDownload }: Props) {
  const failed = status === "error" || status === "conflict";

  return (
    <div className="flex items-center gap-2 text-sm">
      <p role="status" className={failed ? "text-destructive" : "text-muted-foreground"}>
        {LABELS[status]}
      </p>
      {status === "error" && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
      {status === "conflict" && (
        <>
          <Button size="sm" variant="outline" onClick={onDownload}>
            Download my copy
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </>
      )}
    </div>
  );
}
