import { Cloud, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SaveStatus } from "./autosave";

const LABELS: Record<SaveStatus, string> = {
  saved: "Saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  error: "Could not save",
  offline: "Offline: kept in this browser, and sent later",
  signedOut: "Signed out: kept in this browser",
  conflict: "Changed somewhere else",
};

interface Props {
  status: SaveStatus;
  inAccount: boolean;
  onRetry: () => void;
  onDownload: () => void;
  onKeepCopy: () => void;
  onDiscard: () => void;
}

/** Whether the workflow is saved, and where. */
export function SaveStatusBadge(props: Props) {
  const { status, inAccount, onRetry, onDownload, onKeepCopy, onDiscard } = props;
  const failed = status === "error" || status === "conflict";
  const Place = inAccount ? Cloud : HardDrive;
  const place = inAccount ? "in your account" : "in this browser";

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p className="flex items-center gap-1 text-muted-foreground">
        <Place aria-hidden className="size-4" />
        {inAccount ? "Account workflow" : "Browser workflow"}
      </p>
      <p role="status" className={failed ? "text-destructive" : "text-muted-foreground"}>
        {status === "saved" ? `Saved ${place}` : LABELS[status]}
      </p>
      {(status === "error" || status === "offline") && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
      {status === "conflict" && (
        <>
          <Button size="sm" variant="outline" onClick={onKeepCopy}>
            Keep mine as a copy
          </Button>
          <Button size="sm" variant="outline" onClick={onDownload}>
            Download my copy
          </Button>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Discard mine and reload
          </Button>
        </>
      )}
    </div>
  );
}
