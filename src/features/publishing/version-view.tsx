"use client";

import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CorruptWorkflowError, VersionNotFoundError } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import type { Version } from "@/domain/workflow/types";
import { createEditorStore } from "@/features/editor/store";
import { ReadOnlyCanvas } from "@/features/editor/read-only-canvas";
import { EditorStoreContext } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { ReadOnlySettings } from "./read-only-settings";

type State =
  | { status: "loading" | "missing" | "damaged" | "error" }
  | { status: "ready"; version: Version };

export function VersionView({ workflowId, version }: { workflowId: string; version: number }) {
  const repository = useRepository();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    repository.getVersion(workflowId, version).then(
      (found) => active && setState({ status: "ready", version: found }),
      (error: unknown) =>
        active &&
        setState({
          status:
            error instanceof VersionNotFoundError
              ? "missing"
              : error instanceof CorruptWorkflowError
                ? "damaged"
                : "error",
        }),
    );
    return () => {
      active = false;
    };
  }, [repository, workflowId, version]);

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/workflows/${workflowId}`}>
            <ArrowLeft /> Back to the draft
          </Link>
        </Button>
        {state.status === "ready" && (
          <>
            <h1 className="min-w-0 truncate font-semibold">
              {state.version.name}, version {state.version.version}
            </h1>
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <Lock aria-hidden className="size-4" /> Read-only, saved{" "}
              {repository.account ? "in your account" : "in this browser"}
            </p>
          </>
        )}
      </header>
      {state.status === "loading" && (
        <div role="status" aria-label="Loading version" className="p-4">
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {state.status === "missing" && (
        <ListMessage title="Version not found" description="It may have been deleted." />
      )}
      {state.status === "damaged" && (
        <ListMessage title="This version cannot be read" description="Its saved data is damaged." />
      )}
      {state.status === "error" && (
        <ListMessage
          title="Could not open this version"
          description="Storage could not be reached. Reload to try again."
        />
      )}
      {state.status === "ready" && <Published version={state.version} />}
    </main>
  );
}

function Published({ version }: { version: Version }) {
  // A store of its own lets the editor's node cards be reused. Nothing saves it.
  const [store] = useState(() =>
    createEditorStore({ graph: version.graph, catalog: nodeRegistry }),
  );
  return (
    <EditorStoreContext value={store}>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <ReadOnlyCanvas />
        </div>
        <ReadOnlySettings />
      </div>
    </EditorStoreContext>
  );
}
