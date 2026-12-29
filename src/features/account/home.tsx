"use client";

import { WorkflowList } from "@/features/workflow-list/workflow-list";
import { AccountLink } from "./account-link";
import { StorageStatus } from "./storage-status";

/** The workflow list with what accounts add to it. */
export function Home() {
  return (
    <WorkflowList
      account={<AccountLink />}
      status={(refresh) => <StorageStatus onChanged={refresh} />}
    />
  );
}
