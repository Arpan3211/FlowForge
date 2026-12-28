"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

interface Props {
  /** Resolves to why the text was refused, or null once it is imported. */
  onSubmit: (text: string) => Promise<string | null>;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

export function PasteDialog({ onSubmit, onClose, onCloseAutoFocus }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const refused = await onSubmit(text);
    setBusy(false);
    if (refused === null) onClose();
    else setError(refused);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="sm:max-w-2xl">
        <form onSubmit={(event) => void submit(event)} className="grid min-w-0 gap-4">
          <DialogHeader>
            <DialogTitle>Paste a workflow</DialogTitle>
            <DialogDescription>
              Paste the JSON of an exported workflow. It is added as a new workflow.
            </DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="workflow-json">Workflow JSON</Label>
            <textarea
              id="workflow-json"
              autoFocus
              spellCheck={false}
              rows={12}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "workflow-json-error" : undefined}
              className="max-h-[50vh] w-full resize-y rounded-lg border border-input bg-transparent p-2 font-mono text-xs break-all outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            {error && (
              <p id="workflow-json-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || text.trim() === ""}>
              Import
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
