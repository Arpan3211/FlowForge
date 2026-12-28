export interface PortSpec {
  readonly id: string;
  readonly label: string;
}

/** What the domain needs to know about a node type. No UI concerns. */
export interface NodeTypeInfo {
  readonly type: string;
  readonly label: string;
  readonly category: "trigger" | "action" | "logic";
  readonly hasInput: boolean;
  readonly outputs: readonly PortSpec[];
}

/** Passed in by the caller, so domain code never imports the registry. */
export type NodeCatalog = ReadonlyMap<string, NodeTypeInfo>;
