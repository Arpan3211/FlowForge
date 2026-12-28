"use client";

import { Download, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DeleteDialog } from "@/components/delete-dialog";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { useRepository } from "@/data/repository-provider";
import { isSensitiveEntry } from "@/domain/workflow/headers";
import { stringifyRaw } from "@/domain/workflow/raw-json";
import { downloadTextFile } from "@/lib/download";

/** Recovery for a workflow whose stored data fails validation. */
export function DamagedWorkflow({ id, reason }: { id: string; reason: string }) {
  const repository = useRepository();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);

  const download = async () => {
    try {
      let removed = 0;
      const text = stringifyRaw(await repository.getRaw(id), (entry) => {
        const secret = isSensitiveEntry(entry);
        if (secret) removed++;
        return secret;
      });
      downloadTextFile(`${id}.raw.json`, text);
      if (removed) toast.info(`Downloaded without ${removed} sensitive header(s)`);
    } catch {
      toast.error("Could not read the stored data");
    }
  };
  const remove = async () => {
    try {
      await repository.delete(id);
      router.push("/");
    } catch {
      toast.error("Could not delete the workflow");
    }
  };

  return (
    <div role="alert">
      <ListMessage
        title="This workflow cannot be read"
        description={`Its saved data is damaged (${reason}). Download it to keep a copy, or delete it.`}
      >
        <Button variant="outline" onClick={() => void download()}>
          <Download /> Download raw data
        </Button>
        <Button variant="destructive" onClick={() => setConfirming(true)}>
          <Trash2 /> Delete
        </Button>
      </ListMessage>
      {confirming && (
        <DeleteDialog
          name="this damaged workflow"
          onConfirm={() => void remove()}
          onClose={() => setConfirming(false)}
          // Radix restores focus to the button that opened the dialog.
          onCloseAutoFocus={() => {}}
        />
      )}
    </div>
  );
}
