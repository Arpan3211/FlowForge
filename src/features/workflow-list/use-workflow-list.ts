"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRepository } from "@/data/repository-provider";
import type { WorkflowSummary } from "@/domain/workflow/types";

export type ListState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: WorkflowSummary[] };

export function useWorkflowList() {
  const repository = useRepository();
  const [state, setState] = useState<ListState>({ status: "loading" });
  const latestRequest = useRef(0);

  const refresh = useCallback(() => {
    const request = ++latestRequest.current;
    const apply = (next: ListState) => {
      // A slow, older response must not overwrite a newer one.
      if (request === latestRequest.current) setState(next);
    };
    return repository.list().then(
      (items) => apply({ status: "ready", items }),
      () => apply({ status: "error" }),
    );
  }, [repository]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { state, refresh };
}
