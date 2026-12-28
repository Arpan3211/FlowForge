/** The minimum a graph needs for traversal, so this works on unvalidated data. */
interface Traversable {
  nodes: Record<string, unknown>;
  edges: Record<string, { source: string; target: string }>;
}

/**
 * Returns the node ids of one cycle, or null when the graph is acyclic.
 * Iterative depth-first search, so long chains cannot overflow the stack.
 */
export function findCycle(graph: Traversable): string[] | null {
  const next = new Map<string, string[]>();
  for (const { source, target } of Object.values(graph.edges)) {
    const targets = next.get(source);
    if (targets) targets.push(target);
    else next.set(source, [target]);
  }

  const done = new Set<string>();
  for (const root of Object.keys(graph.nodes)) {
    if (done.has(root)) continue;

    const path = [{ id: root, child: 0 }];
    const onPath = new Set([root]);
    let frame = path.at(-1);

    while (frame) {
      const target = next.get(frame.id)?.[frame.child++];
      if (target === undefined) {
        path.pop();
        onPath.delete(frame.id);
        done.add(frame.id);
      } else if (onPath.has(target)) {
        const ids = path.map((step) => step.id);
        return ids.slice(ids.indexOf(target));
      } else if (!done.has(target)) {
        path.push({ id: target, child: 0 });
        onPath.add(target);
      }
      frame = path.at(-1);
    }
  }
  return null;
}
