"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CorruptWorkflowError, WorkflowNotFoundError } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import { DamagedWorkflow } from "./damaged-workflow";
import { ListMessage } from "./list-states";

type State =
  | { status: "loading" }
  | { status: "ready"; name: string }
  | { status: "damaged"; reason: string }
  | { status: "missing" | "error" };

/** Stands in for the editor until milestone 2. */
export function WorkflowPlaceholder({ id }: { id: string }) {
  const repository = useRepository();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    repository.get(id).then(
      ({ summary }) => active && setState({ status: "ready", name: summary.name }),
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

  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-10">
      <Button asChild variant="ghost" className="justify-self-start">
        <Link href="/">
          <ArrowLeft /> All workflows
        </Link>
      </Button>
      {state.status === "loading" && <Skeleton className="h-24 w-full" />}
      {state.status === "ready" && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{state.name}</h1>
          <ListMessage
            title="The editor is not built yet"
            description="The canvas arrives in milestone 2."
          />
        </>
      )}
      {state.status === "damaged" && <DamagedWorkflow id={id} reason={state.reason} />}
      {state.status === "missing" && (
        <ListMessage title="Workflow not found" description="It may have been deleted." />
      )}
      {state.status === "error" && (
        <ListMessage
          title="Could not open this workflow"
          description="Browser storage could not be reached."
        />
      )}
    </main>
  );
}
