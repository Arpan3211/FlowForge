"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  name: string;
  /** How many nodes have edited sample output. */
  samples: number;
  onExport: (includeSamples: boolean) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

export function ExportDialog({ name, samples, onExport, onClose, onCloseAutoFocus }: Props) {
  const [include, setInclude] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Export “{name}”</DialogTitle>
          <DialogDescription>Sensitive headers are never exported.</DialogDescription>
        </DialogHeader>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            checked={include}
            onChange={(event) => setInclude(event.target.checked)}
            aria-describedby="include-samples-warning"
          />
          Include sample output ({samples})
        </label>
        <p id="include-samples-warning" className="text-xs text-destructive">
          Sample output can hold real data or secrets, for example from a pasted API response.
          Anyone with the file can read it.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onExport(include);
              onClose();
            }}
          >
            Export
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
