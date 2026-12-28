import type { Json } from "@/domain/workflow/types";
import type { Scope } from "./evaluate";
import { FUNCTIONS } from "./functions";
import { accessor, childrenOf } from "./paths";

export interface Suggestion {
  label: string;
  /** Text that replaces everything from `from` to the cursor. */
  insert: string;
  detail: string;
}

export interface Completion {
  from: number;
  options: Suggestion[];
}

/** Whether the cursor sits inside an unclosed `{{`. */
export const insideExpression = (before: string) =>
  before.lastIndexOf("{{") > before.lastIndexOf("}}");

// A path being typed: optional root and segments, then the partial last part.
const PATH = /(?:\b(nodes|item)((?:\.\w+|\[\d+\]|\["[^"]*"\])*)\.)?(\w*)$/;
const SEGMENT = /\.(\w+)|\[(\d+)\]|\["([^"]*)"\]/g;

const preview = (value: Json) => {
  if (Array.isArray(value)) return `list of ${value.length}`;
  if (typeof value === "object" && value !== null) return "object";
  return JSON.stringify(value).slice(0, 30);
};

function lookUp(scope: Scope, root: string, segments: string[]): Json | undefined {
  let current: Json | undefined;
  let rest = segments;
  if (root === "item") current = scope.item;
  else {
    const [key, ...others] = segments;
    current = scope.nodes.get(key ?? "");
    rest = others;
  }
  for (const segment of rest) {
    if (current === undefined) return undefined;
    current = childrenOf(current).find(([key]) => String(key) === segment)?.[1];
  }
  return current;
}

/**
 * Whether a finished path should also close its expression: nothing closes it
 * yet, and no bracket is left open, as inside `upper(…`.
 */
function canClose(before: string, after: string) {
  if (/^(?:(?!\{\{)[\s\S])*?\}\}/.test(after)) return false;
  const expression = before.slice(before.lastIndexOf("{{"));
  return expression.split("(").length === expression.split(")").length;
}

/** Suggestions for the text before the cursor, or null when none apply. */
export function complete(before: string, scope: Scope, after = ""): Completion | null {
  if (!insideExpression(before)) return null;
  const match = PATH.exec(before);
  if (!match) return null;
  const [, root, chain = "", partial = ""] = match;
  const from = before.length - partial.length;
  // A value with nothing inside it ends the path.
  const finish = (insert: string, value: Json) =>
    childrenOf(value).length === 0 && canClose(before, after) ? `${insert} }}` : insert;

  if (!root) {
    const names = [...(scope.item === undefined ? [] : ["item"]), "nodes"];
    return {
      from,
      options: [
        ...names.map((name) => ({ label: name, insert: name, detail: "data" })),
        ...[...FUNCTIONS].map(([name, fn]) => ({
          label: name,
          insert: `${name}(`,
          detail: fn.signature,
        })),
      ],
    };
  }

  const segments = [...chain.matchAll(SEGMENT)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
  if (root === "nodes" && segments.length === 0) {
    return {
      from,
      options: [...scope.nodes].map(([key, value]) => ({
        label: key,
        insert: finish(key, value),
        detail: preview(value),
      })),
    };
  }

  const value = lookUp(scope, root, segments);
  if (value === undefined) return null;
  return {
    // Includes the dot, which a bracketed name must replace.
    from: from - 1,
    options: childrenOf(value).map(([key, child]) => ({
      label: `.${key}`,
      insert: finish(accessor(key), child),
      detail: preview(child),
    })),
  };
}
