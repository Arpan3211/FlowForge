"use client";

import { useEffect, useState } from "react";
import { useInAccount } from "@/data/repository-provider";
import { Button } from "@/components/ui/button";
import { defaultSample } from "@/domain/workflow/samples";
import { sampleOutputSchema } from "@/domain/workflow/schema";
import type { Json, WorkflowNode } from "@/domain/workflow/types";
import { useEditorStore } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { CodeEditor } from "./code-editor";
import { useMapping } from "./mapping-context";

const format = (value: Json) => JSON.stringify(value, null, 2);

function parse(text: string): { value: Json } | { error: string } {
  try {
    const result = sampleOutputSchema.safeParse(JSON.parse(text));
    if (result.success) return { value: result.data };
    return { error: result.error.issues[0]?.message ?? "Invalid value" };
  } catch {
    return { error: "Enter valid JSON. The last valid sample is still in use." };
  }
}

/** Example output that downstream suggestions and previews read. */
export function SampleOutput({ node }: { node: WorkflowNode }) {
  const inAccount = useInAccount();
  const store = useEditorStore();
  const { graph } = useMapping();
  const overridden = node.sampleOutput !== undefined;
  const stored = format(node.sampleOutput ?? defaultSample(graph, nodeRegistry, node.id));

  // What is being typed, until the stored value changes some other way.
  const [draft, setDraft] = useState({ base: stored, text: stored });
  if (draft.base !== stored) setDraft({ base: stored, text: stored });
  const parsed = parse(draft.text);
  const error = "error" in parsed ? parsed.error : undefined;

  useEffect(() => {
    const source = `sample:${node.id}`;
    store.getState().setUnwritten(source, error ? `The sample output of “${node.name}” is not saved` : null);
    return () => store.getState().setUnwritten(source, null);
  }, [store, node.id, node.name, error]);

  const change = (text: string) => {
    const next = parse(text);
    if ("value" in next) {
      store.getState().updateNode(node.id, { sampleOutput: next.value });
      // Keep the user's own formatting rather than reformatting mid-typing.
      setDraft({ base: format(next.value), text });
    } else setDraft({ base: stored, text });
  };

  return (
    <details className="rounded-lg border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Sample output</summary>
      <div className="mt-2 grid gap-2">
        <p className="text-xs text-muted-foreground">
          Sample data, not from a run. Later nodes use it for suggestions and previews.
          {overridden ? " You have edited it." : " Generated from this node’s settings."}
        </p>
        <p className="text-xs text-muted-foreground">
          {inAccount
            ? "Edits are encrypted in your account, but an unsent copy may sit unencrypted in this browser, so do not paste real secrets."
            : "Edits are saved unencrypted in this browser, so do not paste real secrets."}{" "}
          They are left out of copies, published versions and, unless you ask, exports.
        </p>
        <CodeEditor
          value={draft.text}
          onChange={change}
          multiline
          language="json"
          attributes={{
            "aria-label": "Sample output (sample data)",
            "aria-invalid": String(Boolean(error)),
          }}
        />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          disabled={!overridden}
          onClick={() => store.getState().updateNode(node.id, { sampleOutput: undefined })}
        >
          Reset to default
        </Button>
      </div>
    </details>
  );
}
