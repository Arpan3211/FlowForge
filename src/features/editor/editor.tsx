"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CorruptWorkflowError, WorkflowNotFoundError } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import type { Workflow } from "@/domain/workflow/types";
import { DamagedWorkflow } from "./damaged-workflow";
import { Workspace } from "./workspace";

type State =
  | { status: "loading" }
  | { status: "ready"; workflow: Workflow }
  | { status: "damaged"; reason: string }
  | { status: "missing" | "error" };

export function Editor({ id }: { id: string }) {
  const repository = useRepository();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    repository.get(id).then(
      (workflow) => active && setState({ status: "ready", workflow }),
      (error: unknown) => {
        if (!active) return;
        if (error instanceof CorruptWorkflowError) {
          setState({ status: "damaged", reason: error.reason });
        } else {
          setState({ status: error instanceof WorkflowNotFoundError ? "missing" : "error" });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [repository, id]);

  if (state.status === "ready") return <Workspace workflow={state.workflow} />;

  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-10">
      <Button asChild variant="ghost" className="justify-self-start">
        <Link href="/">All workflows</Link>
      </Button>
      {state.status === "loading" && (
        <div role="status" aria-label="Loading workflow">
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {state.status === "damaged" && <DamagedWorkflow id={id} reason={state.reason} />}
      {state.status === "missing" && (
        <ListMessage title="Workflow not found" description="It may have been deleted." />
      )}
      {state.status === "error" && (
        <ListMessage
          title="Could not open this workflow"
          description={
            repository.account
              ? "Your account could not be reached."
              : "Browser storage could not be reached."
          }
        >
          <Button variant="outline" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </ListMessage>
      )}
    </main>
  );
}
