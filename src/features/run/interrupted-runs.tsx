"use client";

import { useEffect } from "react";
import { useRepository } from "@/data/repository-provider";
import { markAllInterrupted } from "./mark-interrupted";

/** Settles runs left behind by closed tabs, once, when the app opens. */
export function InterruptedRuns() {
  const repository = useRepository();
  useEffect(() => {
    // An account's server decides this itself.
    if (repository.decidesInterrupted) return;
    // The history view checks again, so a failure here can be ignored.
    markAllInterrupted(repository).catch(() => {});
  }, [repository]);
  return null;
}
