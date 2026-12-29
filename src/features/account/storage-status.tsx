"use client";

import { HardDrive, UserCheck } from "lucide-react";
import { authClient } from "./auth-client";
import { ClearLocalData } from "./clear-local-data";

/** Says who is using the app and where the work is, which is always here. */
export function StorageStatus({ onCleared }: { onCleared: () => void }) {
  const { data, error, isPending } = authClient.useSession();
  if (isPending) return null;
  // 503 means there are no accounts, so everyone is a guest. Any other failure
  // leaves it unknown, and a signed-in user must not be called a guest.
  const unknown = !data && error && error.status !== 503;
  const Icon = data ? UserCheck : HardDrive;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm">
      <Icon aria-hidden className="size-4 text-muted-foreground" />
      {unknown ? (
        <p>
          Could not check whether you are signed in. Your work is saved in this browser only.
        </p>
      ) : data ? (
        <p>
          <strong>Signed in</strong> as {data.user.email}. Your workflows are still saved in this
          browser only, not in your account.
        </p>
      ) : (
        <>
          <p>
            <strong>Guest mode.</strong> Your work is saved in this browser only.
          </p>
          <ClearLocalData onCleared={onCleared} />
        </>
      )}
    </div>
  );
}
