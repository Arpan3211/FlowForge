"use client";

import { Cloud, HardDrive } from "lucide-react";
import { useAccount } from "./account-provider";
import { ClearLocalData } from "./clear-local-data";
import { ImportLocal } from "./import-local";
import { UnsentChanges } from "./unsent-changes";

/** Says who is using the app and where the work is saved. */
export function StorageStatus({ onChanged }: { onChanged: () => void }) {
  const { binding } = useAccount();
  const signedIn = binding.kind === "user";
  const Icon = signedIn ? Cloud : HardDrive;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {signedIn ? (
          <>
            <p>
              <strong>Signed in</strong> as {binding.email}. These workflows are saved to your
              account.
            </p>
            <ImportLocal onImported={onChanged} />
          </>
        ) : binding.unchecked ? (
          <p>Could not check whether you are signed in. Showing what this browser holds.</p>
        ) : (
          <>
            <p>
              <strong>Guest mode.</strong> Your work is saved in this browser only.
            </p>
            <ClearLocalData onCleared={onChanged} />
          </>
        )}
      </div>
      {signedIn && <UnsentChanges onChanged={onChanged} />}
    </div>
  );
}
