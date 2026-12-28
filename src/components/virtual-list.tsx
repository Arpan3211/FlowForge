"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

const OVERSCAN = 4;
/** Used until the box has been measured, and where it cannot be. */
const FIRST_HEIGHT = 600;

interface Props<T> {
  items: readonly T[];
  rowHeight: number;
  label: string;
  keyOf: (item: T) => string;
  /** The row's control, which must take the given tab index. */
  children: (item: T, tabIndex: 0 | -1) => ReactNode;
  /** Focus this row when the list appears. */
  initialKey?: string | undefined;
}

/**
 * Renders only the rows in view. One row is in the tab order; arrows, Page Up
 * and Down, Home and End move between rows.
 */
export function VirtualList<T>(props: Props<T>) {
  const { items, rowHeight, label, keyOf, children, initialKey } = props;
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: FIRST_HEIGHT });
  const [active, setActive] = useState(() =>
    Math.max(0, items.findIndex((item) => keyOf(item) === initialKey)),
  );
  /** A row to focus once it has been rendered. */
  const [wanted, setWanted] = useState<number | null>(initialKey ? active : null);

  const measure = () => {
    const element = box.current!;
    setView({ top: element.scrollTop, height: element.clientHeight || FIRST_HEIGHT });
  };

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (wanted === null) return;
    const row = box.current?.querySelector<HTMLElement>(`[data-row="${wanted}"] > *`);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: "nearest" });
    setWanted(null);
  }, [wanted, view]);

  const onKeyDown = (event: KeyboardEvent) => {
    const page = Math.max(1, Math.floor(view.height / rowHeight) - 1);
    const steps: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: page,
      PageUp: -page,
      Home: -items.length,
      End: items.length,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(items.length - 1, active + step));
    setActive(next);
    setWanted(next);
  };

  const first = Math.max(0, Math.floor(view.top / rowHeight) - OVERSCAN);
  const last = Math.min(items.length, Math.ceil((view.top + view.height) / rowHeight) + OVERSCAN);
  const shown = new Set<number>();
  for (let i = first; i < last; i++) shown.add(i);
  // Kept while scrolled away, so that focus and the tab stop are not lost.
  if (items.length > 0) shown.add(Math.min(active, items.length - 1));
  if (wanted !== null) shown.add(wanted);

  return (
    <div ref={box} onScroll={measure} className="min-h-0 flex-1 overflow-y-auto">
      <ul
        aria-label={label}
        onKeyDown={onKeyDown}
        className="relative"
        style={{ height: items.length * rowHeight }}
      >
        {[...shown]
          .sort((a, b) => a - b)
          .map((index) => (
            <li
              key={keyOf(items[index]!)}
              data-row={index}
              aria-posinset={index + 1}
              aria-setsize={items.length}
              onFocus={() => setActive(index)}
              className="absolute inset-x-0"
              style={{ top: index * rowHeight, height: rowHeight }}
            >
              {children(items[index]!, index === active ? 0 : -1)}
            </li>
          ))}
      </ul>
    </div>
  );
}
