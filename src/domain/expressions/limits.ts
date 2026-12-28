/** Bounds that keep a hostile or mistaken expression cheap to handle. */
export const MAX_TEMPLATE_LENGTH = 10_000;
export const MAX_EXPRESSIONS = 50;
export const MAX_DEPTH = 32;
export const MAX_TEXT_LENGTH = 100_000;

/** Names that would reach a prototype. Refused wherever a property is named. */
export const BLOCKED_NAMES: ReadonlySet<string> = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

export class ExpressionError extends Error {
  override name = "ExpressionError";
  constructor(
    message: string,
    readonly position = 0,
    /** A path that is not there, which `default()` may replace. */
    readonly missing = false,
  ) {
    super(message);
  }
}
