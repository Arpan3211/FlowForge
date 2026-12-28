"use client";

import { TriangleAlert } from "lucide-react";
import type { Scope } from "@/domain/expressions/evaluate";
import { asText } from "@/domain/expressions/functions";
import { evaluateTemplate } from "@/domain/expressions/template";
import { referenceWarnings } from "@/domain/workflow/references";
import { nodeRegistry } from "@/nodes/registry";
import { useMapping } from "./mapping-context";

interface Props {
  text: string;
  scope: Scope;
  /** For masked values, which a preview would give away. */
  hidePreview?: boolean;
}

/** Live preview against sample data, and warnings about what is referenced. */
export function FieldFeedback({ text, scope, hidePreview = false }: Props) {
  const { graph, nodeId } = useMapping();
  if (!text.includes("{{")) return null;

  const warnings = referenceWarnings(graph, nodeRegistry, nodeId, text);
  const result = evaluateTemplate(text, scope);
  const shown = result.ok ? asText(result.value) : result.error;

  return (
    <div className="grid gap-1 text-xs">
      {hidePreview ? (
        <p className="text-muted-foreground">Preview hidden for a sensitive header.</p>
      ) : (
        <p className="break-all text-muted-foreground">
          {result.ok ? "Preview (sample data): " : "No preview: "}
          <output className="font-mono text-foreground">
            {shown.length > 200 ? `${shown.slice(0, 200)}…` : shown}
          </output>
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} className="flex gap-1 text-amber-700 dark:text-amber-400">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
          {warning}
        </p>
      ))}
    </div>
  );
}
