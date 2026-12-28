import { useEditor } from "./store-context";

export function EmptyCanvasHint() {
  const empty = useEditor((state) => Object.keys(state.graph.nodes).length === 0);
  if (!empty) return null;
  return (
    <p className="pointer-events-none absolute inset-0 grid place-content-center px-6 text-center text-sm text-muted-foreground">
      This workflow is empty. Drag a node here, or press Enter on one in the palette.
    </p>
  );
}
