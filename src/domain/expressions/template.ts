import type { Json } from "@/domain/workflow/types";
import { evaluate, type Scope } from "./evaluate";
import { asText, limitText } from "./functions";
import { ExpressionError, MAX_EXPRESSIONS, MAX_TEMPLATE_LENGTH } from "./limits";
import { parseExpression, type Expr } from "./parser";

export type Part = string | Expr;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Splits text into literal parts and parsed `{{ … }}` expressions. */
export function parseTemplate(source: string): Result<Part[]> {
  if (source.length > MAX_TEMPLATE_LENGTH) return { ok: false, error: "The text is too long" };

  const parts: Part[] = [];
  let at = 0;
  let count = 0;
  try {
    for (;;) {
      const open = source.indexOf("{{", at);
      if (open === -1) break;
      if (++count > MAX_EXPRESSIONS) throw new ExpressionError("Too many expressions");
      if (open > at) parts.push(source.slice(at, open));
      const { expr, end } = parseExpression(source, open + 2);
      parts.push(expr);
      at = end;
    }
  } catch (error) {
    if (!(error instanceof ExpressionError)) throw error;
    return { ok: false, error: error.message };
  }
  if (at < source.length) parts.push(source.slice(at));
  return { ok: true, value: parts };
}

/**
 * A template that is exactly one expression keeps its type, so a list stays a
 * list. Anything else becomes text. Never throws.
 */
export function evaluateTemplate(source: string, scope: Scope): Result<Json> {
  const parsed = parseTemplate(source);
  if (!parsed.ok) return parsed;
  const parts = parsed.value;
  try {
    const [only] = parts;
    if (parts.length === 1 && typeof only === "object") {
      return { ok: true, value: evaluate(only, scope) };
    }
    let text = "";
    for (const part of parts) {
      text = limitText(text + (typeof part === "string" ? part : asText(evaluate(part, scope))));
    }
    return { ok: true, value: text };
  } catch (error) {
    if (!(error instanceof ExpressionError)) throw error;
    return { ok: false, error: error.message };
  }
}
