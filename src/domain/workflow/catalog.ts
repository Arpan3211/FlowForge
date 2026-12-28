/**
 * What the domain needs to know about a node type. Behaviour only: labels,
 * icons and form layout belong to the UI and never reach the domain.
 */
export interface NodeTypeInfo {
  readonly type: string;
  readonly hasInput: boolean;
  /** Output port ids. */
  readonly outputs: readonly string[];
  /** Config keys that hold `{ name, value }` header lists. */
  readonly headerKeys?: readonly string[];
}

/** Passed in by the caller, so domain code never imports the registry. */
export type NodeCatalog = ReadonlyMap<string, NodeTypeInfo>;
