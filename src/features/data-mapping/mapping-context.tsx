"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { Scope } from "@/domain/expressions/evaluate";
import { evaluateTemplate } from "@/domain/expressions/template";
import { sampleScope } from "@/domain/workflow/samples";
import type { NodeId, WorkflowGraph } from "@/domain/workflow/types";
import { useEditor } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";

/** Where data picked from the list goes: the field focused last. */
export interface InsertTarget {
  id: string;
  label: string;
  insert: (path: string) => void;
}

interface Mapping {
  nodeId: NodeId;
  graph: WorkflowGraph;
  scope: Scope;
  target: InsertTarget | null;
  setTarget: Dispatch<SetStateAction<InsertTarget | null>>;
}

const MappingContext = createContext<Mapping | null>(null);

export function MappingProvider({ nodeId, children }: { nodeId: NodeId; children: ReactNode }) {
  const graph = useEditor((state) => state.graph);
  const scope = useMemo(() => sampleScope(graph, nodeRegistry, nodeId), [graph, nodeId]);
  const [target, setTarget] = useState<InsertTarget | null>(null);
  const value = useMemo(
    () => ({ nodeId, graph, scope, target, setTarget }),
    [nodeId, graph, scope, target],
  );
  return <MappingContext value={value}>{children}</MappingContext>;
}

export function useMapping(): Mapping {
  const mapping = useContext(MappingContext);
  if (!mapping) throw new Error("MappingProvider is missing");
  return mapping;
}

/** Inside a filter, `item` is the first entry of the list being filtered. */
export function withItem(scope: Scope, list: string | undefined): Scope {
  if (list === undefined) return scope;
  const result = evaluateTemplate(list, scope);
  const item = result.ok && Array.isArray(result.value) ? result.value[0] : undefined;
  return { ...scope, item };
}
