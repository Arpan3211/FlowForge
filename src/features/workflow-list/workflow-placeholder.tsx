"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkflowNotFoundError } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import { ListMessage } from "./list-states";

type State =
  | { status: "loading" }
  | { status: "ready"; name: string }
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
        const status = error instanceof WorkflowNotFoundError ? "missing" : "error";
        if (active) setState({ status });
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
      {state.status === "missing" && (
        <ListMessage title="Workflow not found" description="It may have been deleted." />
      )}
      {state.status === "error" && (
        <ListMessage
          title="Could not open this workflow"
          description="Its saved data could not be read."
        />
      )}
    </main>
  );
}
