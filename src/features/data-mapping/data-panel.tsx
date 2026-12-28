"use client";

import { listPaths, accessor } from "@/domain/expressions/paths";
import type { Json } from "@/domain/workflow/types";
import { PATH_TYPE } from "./insertion";
import { useMapping, withItem } from "./mapping-context";

const summary = (value: Json) => {
  if (Array.isArray(value)) return `list of ${value.length}`;
  if (typeof value === "object" && value !== null) return "object";
  return JSON.stringify(value).slice(0, 24);
};

function PathList({ root, value }: { root: string; value: Json }) {
  const { target } = useMapping();

  return (
    <ul className="grid gap-0.5">
      {listPaths(root, value).map(({ path, value: at }) => (
        <li key={path}>
          <button
            type="button"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(PATH_TYPE, path);
              // For password boxes, which drop plain text themselves.
              event.dataTransfer.setData("text/plain", `{{ ${path} }}`);
            }}
            onClick={() => target?.insert(path)}
            className="flex w-full cursor-grab justify-between gap-2 rounded px-1.5 py-0.5 text-left font-mono text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="min-w-0 truncate">{path.slice(root.length) || "(all)"}</span>
            <span className="shrink-0 text-muted-foreground">{summary(at)}</span>
            {/* The name keeps the visible text, then says what pressing does. */}
            <span className="sr-only">, insert {path}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The output of every earlier node, to drag or press Enter on. */
export function DataPanel({ itemsFrom }: { itemsFrom: string | undefined }) {
  const { graph, scope, target } = useMapping();
  const { item } = withItem(scope, itemsFrom);
  const nodes = Object.values(graph.nodes);
  const sources = [...scope.nodes];

  return (
    <details className="rounded-lg border px-3 py-2" open>
      <summary className="cursor-pointer text-sm font-medium">Available data (sample)</summary>
      <p className="my-1 text-xs text-muted-foreground">
        {target
          ? `Drag onto a field, or press Enter to insert into “${target.label}”.`
          : "Focus a field, then press Enter on a value. You can also drag it."}
      </p>
      {sources.length === 0 && item === undefined && (
        <p className="text-xs">Connect an earlier node to use its output here.</p>
      )}
      <div className="max-h-48 overflow-y-auto">
      {item !== undefined && <PathList root="item" value={item} />}
      {sources.map(([key, value]) => (
        <section key={key} className="mt-2">
          <h3 className="text-xs font-medium">
            {nodes.find((node) => node.key === key)?.name} <code>({key})</code>
          </h3>
          <PathList root={`nodes${accessor(key)}`} value={value} />
        </section>
      ))}
      </div>
    </details>
  );
}
