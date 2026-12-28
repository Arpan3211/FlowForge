"use client";

import { isSensitiveEntry, MASK } from "@/domain/workflow/headers";
import type { Json } from "@/domain/workflow/types";
import { useEditor } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";

function show(value: Json | undefined): string {
  if (value === undefined || value === "") return "—";
  if (!Array.isArray(value)) return typeof value === "string" ? value : JSON.stringify(value);
  const rows = value.map((row) => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return JSON.stringify(row);
    return `${row.name}: ${isSensitiveEntry(row) ? MASK : row.value}`;
  });
  return rows.join("\n") || "—";
}

/** The selected node's settings as text. Nothing here can be edited. */
export function ReadOnlySettings() {
  const node = useEditor((state) =>
    state.selectedNodes.size === 1 ? state.graph.nodes[[...state.selectedNodes][0]!] : undefined,
  );

  let content = <p className="text-muted-foreground">Select a node to see its settings.</p>;
  if (node) {
    const ui = nodeUi(node.type);
    const config = { ...nodeRegistry.get(node.type)?.defaults, ...node.config };
    const rows: [string, string][] = [
      ...ui.fields
        .filter((field) => field.visibleWhen?.(config) ?? true)
        .map((field): [string, string] => [field.label, show(config[field.name])]),
      ["Timeout (ms)", String(node.policy.timeoutMs)],
      ["Attempts", String(node.policy.maxAttempts)],
      ["Wait between attempts (ms)", String(node.policy.backoffMs)],
    ];
    content = (
      <>
        <h2 className="font-medium">{node.name}</h2>
        <p className="text-xs text-muted-foreground">
          {ui.label}, referred to as <code>{node.key}</code>
        </p>
        <dl className="mt-3 grid gap-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-mono text-xs break-all whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }

  return (
    <aside aria-label="Node settings (read-only)" className="w-80 shrink-0 overflow-y-auto border-l p-3 text-sm">
      {content}
    </aside>
  );
}
