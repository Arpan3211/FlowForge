import type { Json } from "@/domain/workflow/types";
import { ExpressionError, MAX_TEXT_LENGTH } from "./limits";

export interface ExpressionFunction {
  readonly arity: readonly [min: number, max: number];
  readonly signature: string;
  run(args: Json[]): Json;
}

export const asText = (value: Json): string =>
  typeof value === "string" ? value : JSON.stringify(value);

export function limitText(text: string): string {
  if (text.length > MAX_TEXT_LENGTH) throw new ExpressionError("The result is too long");
  return text;
}

const text = (value: Json | undefined): string => {
  if (typeof value !== "string") throw new ExpressionError("Expected text");
  return value;
};
const list = (value: Json | undefined): Json[] => {
  if (!Array.isArray(value)) throw new ExpressionError("Expected a list");
  return value;
};
const finite = (value: number): number => {
  if (!Number.isFinite(value)) throw new ExpressionError("Not a number");
  return value;
};

const define = (
  signature: string,
  arity: ExpressionFunction["arity"],
  run: ExpressionFunction["run"],
): ExpressionFunction => ({ signature, arity, run });

/**
 * The only things an expression can call. A Map, so that names such as
 * "constructor" can never be found on it. `default` is evaluated lazily by the
 * evaluator.
 */
export const FUNCTIONS: ReadonlyMap<string, ExpressionFunction> = new Map([
  ["upper", define("upper(text)", [1, 1], ([a]) => text(a).toUpperCase())],
  ["lower", define("lower(text)", [1, 1], ([a]) => text(a).toLowerCase())],
  ["trim", define("trim(text)", [1, 1], ([a]) => text(a).trim())],
  [
    "length",
    define("length(textOrList)", [1, 1], ([a]) =>
      typeof a === "string" ? a.length : list(a).length,
    ),
  ],
  [
    "join",
    define("join(list, separator)", [1, 2], ([a, separator = ", "]) =>
      limitText(list(a).map(asText).join(text(separator))),
    ),
  ],
  ["first", define("first(list)", [1, 1], ([a]) => list(a)[0] ?? null)],
  ["last", define("last(list)", [1, 1], ([a]) => list(a).at(-1) ?? null)],
  ["round", define("round(number)", [1, 1], ([a]) => Math.round(finite(Number(a))))],
  ["number", define("number(value)", [1, 1], ([a]) => finite(Number(text(asText(a ?? null)))))],
  ["string", define("string(value)", [1, 1], ([a]) => limitText(asText(a ?? null)))],
  ["default", define("default(value, fallback)", [2, 2], ([a]) => a ?? null)],
]);
