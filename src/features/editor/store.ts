import type { EdgeChange, NodeChange } from "@xyflow/react";
import { createStore } from "zustand/vanilla";
import {
  copySelection,
  preparePaste,
  readClipboard,
  type Copied,
} from "@/domain/workflow/clipboard";
import type { Command, NodePatch, Position } from "@/domain/workflow/commands";
import { checkConnection, type NewConnection } from "@/domain/workflow/connections";
import { singleChangePath } from "@/domain/workflow/equal";
import { createNode } from "@/domain/workflow/factory";
import * as history from "@/domain/workflow/history";
import { layoutGraph, type Size } from "@/domain/workflow/layout";
import { edgeIdSchema } from "@/domain/workflow/schema";
import type { EdgeId, NodeId, WorkflowGraph } from "@/domain/workflow/types";
import type { NodeDefinition } from "@/nodes/definition";

export interface EditorState extends history.History {
  selectedNodes: ReadonlySet<NodeId>;
  selectedEdges: ReadonlySet<EdgeId>;
  /** Where nodes are while being dragged, before the move is committed. */
  dragPositions: ReadonlyMap<string, Position>;
  /** Rendered sizes reported by React Flow. */
  sizes: ReadonlyMap<string, Size>;

  run(command: Command, mergeKey?: string): void;
  undo(): void;
  redo(): void;
  onNodesChange(changes: Iterable<NodeChange>): void;
  onEdgesChange(changes: Iterable<EdgeChange>): void;
  /** Returns why the connection was refused, or null when it was made. */
  connect(connection: NewConnection): string | null;
  addNode(definition: NodeDefinition, defaultName: string, position: Position): void;
  selectAll(): void;
  clearSelection(): void;
  removeSelection(): void;
  /** `removed` counts sensitive headers left out of the clipboard text. */
  copy(): { text: string; removed: number; samples: number } | null;
  duplicate(): void;
  /** False when the text is not FlowForge nodes. */
  paste(text: string): boolean;
  autoLayout(): void;
  /** Consecutive edits of one value become a single undo step. */
  updateNode(id: NodeId, patch: NodePatch): void;
  /** Ends the current merge group, for example when a field loses focus. */
  seal(): void;
  /** A setting the panel should focus, set when an issue is picked. */
  focusRequest: FocusRequest | null;
  focusField(nodeId: NodeId, path?: FocusRequest["path"]): void;
  clearFocusRequest(): void;
  /** Text on screen that is not in the graph, so it cannot be published yet. */
  unwritten: ReadonlyMap<string, string>;
  setUnwritten(source: string, message: string | null): void;
  /** Replaces the draft, as one undoable step. */
  restore(graph: WorkflowGraph): void;
}

export interface FocusRequest {
  nodeId: NodeId;
  /** The setting to focus; the node name when empty. */
  path: readonly (string | number)[] | undefined;
}

interface Options {
  graph: WorkflowGraph;
  catalog: ReadonlyMap<string, NodeDefinition>;
  createId?: () => string;
}

/**
 * The last copy, complete. The system clipboard only gets the stripped text, so
 * pasting within this tab keeps headers that never left the app.
 */
let lastCopy: Copied | null = null;
/** For leaving an account: the copy holds headers that must not carry over. */
export const forgetClipboard = () => {
  lastCopy = null;
};

/** Returns the same set when nothing changes, so subscribers stay quiet. */
function toggle<T>(set: ReadonlySet<T>, changes: [T, boolean][]): ReadonlySet<T> {
  const effective = changes.filter(([id, selected]) => set.has(id) !== selected);
  if (effective.length === 0) return set;
  const next = new Set(set);
  for (const [id, selected] of effective) {
    if (selected) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function createEditorStore({
  graph,
  catalog,
  createId = () => crypto.randomUUID(),
}: Options) {
  return createStore<EditorState>()((set, get) => {
    const select = (nodes: ReadonlySet<NodeId>, edges: ReadonlySet<EdgeId>) => {
      const state = get();
      if (nodes === state.selectedNodes && edges === state.selectedEdges) return;
      // A new selection ends the current merge group.
      set({ ...history.seal(state), selectedNodes: nodes, selectedEdges: edges });
    };
    const run = (command: Command, mergeKey?: string) =>
      set(history.execute(get(), command, mergeKey));

    const insert = (fragment: WorkflowGraph) => {
      const { nodes, edges } = preparePaste(get().graph, fragment, createId);
      run({ type: "addElements", nodes, edges });
      select(new Set(nodes.map((node) => node.id)), new Set(edges.map((edge) => edge.id)));
    };

    return {
      ...history.createHistory(graph),
      selectedNodes: new Set(),
      selectedEdges: new Set(),
      dragPositions: new Map(),
      sizes: new Map(),

      run,
      undo: () => set(history.undo(get())),
      redo: () => set(history.redo(get())),

      onNodesChange(changes) {
        const selection: [NodeId, boolean][] = [];
        const dragged = new Map(get().dragPositions);
        const moved: Record<NodeId, Position> = {};
        let sizes: Map<string, Size> | null = null;
        let dragChanged = false;
        let fromDrag = false;

        for (const change of changes) {
          if (change.type === "select") {
            selection.push([change.id as NodeId, change.selected]);
          } else if (change.type === "dimensions" && change.dimensions) {
            sizes ??= new Map(get().sizes);
            sizes.set(change.id, change.dimensions);
          } else if (change.type === "position") {
            if (change.dragging && change.position) {
              dragged.set(change.id, change.position);
              dragChanged = true;
            } else {
              // A drag ending, or a keyboard nudge.
              const position = change.position ?? dragged.get(change.id);
              fromDrag = dragged.delete(change.id) || fromDrag;
              dragChanged ||= fromDrag;
              if (position) moved[change.id as NodeId] = position;
            }
          }
        }

        if (sizes) set({ sizes });
        if (dragChanged) set({ dragPositions: dragged });
        const ids = Object.keys(moved);
        if (ids.length > 0) {
          // Repeated arrow presses on one selection undo together.
          const mergeKey = fromDrag ? undefined : `nudge:${ids.sort().join()}`;
          run({ type: "moveNodes", positions: moved }, mergeKey);
        }
        select(toggle(get().selectedNodes, selection), get().selectedEdges);
      },

      onEdgesChange(changes) {
        const selection: [EdgeId, boolean][] = [];
        for (const change of changes) {
          if (change.type === "select") selection.push([change.id as EdgeId, change.selected]);
        }
        select(get().selectedNodes, toggle(get().selectedEdges, selection));
      },

      connect(connection) {
        const check = checkConnection(get().graph, catalog, connection);
        if (!check.ok) return check.reason;
        const edge = { ...connection, id: edgeIdSchema.parse(createId()) };
        run({ type: "addElements", nodes: [], edges: [edge] });
        return null;
      },

      addNode({ type, defaults }, defaultName, position) {
        const node = createNode(get().graph, { type, defaults, defaultName }, position, createId);
        run({ type: "addElements", nodes: [node], edges: [] });
        select(new Set([node.id]), new Set());
      },

      selectAll() {
        const { graph } = get();
        select(
          new Set(Object.keys(graph.nodes) as NodeId[]),
          new Set(Object.keys(graph.edges) as EdgeId[]),
        );
      },

      clearSelection: () => select(new Set(), new Set()),

      removeSelection() {
        const { selectedNodes, selectedEdges } = get();
        run({ type: "removeElements", nodeIds: [...selectedNodes], edgeIds: [...selectedEdges] });
        select(new Set(), new Set());
      },

      copy() {
        const copied = copySelection(get().graph, get().selectedNodes, catalog);
        if (!copied) return null;
        lastCopy = copied;
        return { text: copied.text, removed: copied.removed, samples: copied.samples };
      },

      // Straight from the graph, so the last real copy is not disturbed.
      duplicate() {
        const copied = copySelection(get().graph, get().selectedNodes, catalog);
        if (copied) insert(copied.fragment);
      },

      paste(text) {
        const fragment = text === lastCopy?.text ? lastCopy.fragment : readClipboard(text, catalog);
        if (!fragment) return false;
        insert(fragment);
        return true;
      },

      updateNode(id, patch) {
        const node = get().graph.nodes[id];
        if (!node) return;
        // A sample is one document: typing in it is one undo step, resetting another.
        const path = patch.sampleOutput === undefined
          ? singleChangePath(node, { ...node, ...patch })
          : "sampleOutput";
        run({ type: "updateNode", id, patch }, path ? `edit:${id}:${path}` : undefined);
      },

      seal: () => set(history.seal(get())),

      focusRequest: null,
      focusField(nodeId, path) {
        if (!get().graph.nodes[nodeId]) return;
        select(new Set([nodeId]), new Set());
        set({ focusRequest: { nodeId, path } });
      },
      clearFocusRequest: () => set({ focusRequest: null }),

      unwritten: new Map(),
      setUnwritten(source, message) {
        const current = get().unwritten;
        if ((current.get(source) ?? null) === message) return;
        const next = new Map(current);
        if (message === null) next.delete(source);
        else next.set(source, message);
        set({ unwritten: next });
      },

      restore(graph) {
        select(new Set(), new Set());
        run({ type: "replaceGraph", graph });
      },

      autoLayout() {
        const { graph, sizes } = get();
        run({ type: "moveNodes", positions: layoutGraph(graph, sizes) });
      },
    };
  });
}

export type EditorStore = ReturnType<typeof createEditorStore>;
