"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { UnsentDraft } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import { RESUME_EVENT } from "@/lib/resume";

/**
 * Sends what was edited offline, and lists what would overwrite something, for
 * the user to keep as a copy or drop.
 */
export function UnsentChanges({ onChanged }: { onChanged: () => void }) {
  const account = useRepository().account;
  const [conflicts, setConflicts] = useState<UnsentDraft[]>([]);

  const send = useCallback(async () => {
    if (!account) return;
    const before = await account.countUnsent();
    const found = await account.sendUnsent();
    setConflicts(found);
    if ((await account.countUnsent()) !== before) onChanged();
  }, [account, onChanged]);

  useEffect(() => {
    const retry = () => void send().catch(() => {});
    retry();
    window.addEventListener("online", retry);
    window.addEventListener(RESUME_EVENT, retry);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener(RESUME_EVENT, retry);
    };
  }, [send]);

  if (!account || conflicts.length === 0) return null;
  const settle = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast.success(done);
      onChanged();
      await send();
    } catch {
      toast.error("That did not work. Your changes are still kept here.");
    }
  };

  return (
    <section aria-label="Unsent changes" className="grid gap-2 rounded-lg border p-3 text-sm">
      <h2 className="font-medium">Changes that were not saved</h2>
      <ul className="grid gap-2">
        {conflicts.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-2">
            <p className="mr-auto">
              <strong>{entry.name}</strong>{" "}
              {entry.deleted ? "was deleted." : "was changed somewhere else."}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void settle(() => account.keepAsCopy(entry.id), "Kept as a copy")}
            >
              Keep mine as a copy
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void settle(() => account.discard(entry.id), "Discarded")}
            >
              Discard
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
