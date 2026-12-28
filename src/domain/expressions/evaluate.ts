import { isEqualJson } from "@/domain/workflow/equal";
import type { Json } from "@/domain/workflow/types";
import { asText, FUNCTIONS, limitText } from "./functions";
import { BLOCKED_NAMES, ExpressionError } from "./limits";
import type { Expr } from "./parser";

/** Everything an expression can see. There is no access to anything global. */
export interface Scope {
  nodes: ReadonlyMap<string, Json>;
  /** The current list item, inside a filter. */
  item?: Json | undefined;
}

const missing = (message: string) => new ExpressionError(message, 0, true);

/** Own data properties only; nothing inherited is reachable. */
function property(object: Json, key: Json): Json {
  const name = String(key);
  if (BLOCKED_NAMES.has(name)) throw new ExpressionError(`"${name}" cannot be used`);

  if (Array.isArray(object) || typeof object === "string") {
    if (name === "length") return object.length;
    if (Array.isArray(object) && /^\d+$/.test(name) && Number(name) < object.length) {
      return object[Number(name)]!;
    }
  } else if (typeof object === "object" && object !== null && Object.hasOwn(object, name)) {
    return object[name]!;
  }
  throw missing(`"${name}" does not exist`);
}

function arithmetic(operator: string, left: Json, right: Json): Json {
  if (operator === "+" && (typeof left === "string" || typeof right === "string")) {
    return limitText(asText(left) + asText(right));
  }
  if (operator === "<" || operator === ">" || operator === "<=" || operator === ">=") {
    const comparable =
      (typeof left === "number" && typeof right === "number") ||
      (typeof left === "string" && typeof right === "string");
    if (!comparable) throw new ExpressionError(`Cannot compare with ${operator}`);
    if (operator === "<") return left < right;
    if (operator === ">") return left > right;
    return operator === "<=" ? left <= right : left >= right;
  }
  if (typeof left !== "number" || typeof right !== "number") {
    throw new ExpressionError(`"${operator}" needs two numbers`);
  }
  const result =
    operator === "+"
      ? left + right
      : operator === "-"
        ? left - right
        : operator === "*"
          ? left * right
          : operator === "/"
            ? left / right
            : left % right;
  if (!Number.isFinite(result)) throw new ExpressionError("The result is not a number");
  return result;
}

/** A tree walk; the parser has already bounded its depth. */
export function evaluate(expr: Expr, scope: Scope): Json {
  const run = (child: Expr) => evaluate(child, scope);

  switch (expr.type) {
    case "literal":
      return expr.value;
    case "node": {
      const value = scope.nodes.get(expr.key);
      if (value === undefined) throw missing(`No data for "${expr.key}"`);
      return value;
    }
    case "item":
      if (scope.item === undefined) throw missing("There is no list item here");
      return scope.item;
    case "member":
      return property(run(expr.object), run(expr.property));
    case "unary": {
      const value = run(expr.operand);
      if (expr.operator === "!") return !value;
      if (typeof value !== "number") throw new ExpressionError("Only numbers can be negated");
      return -value;
    }
    case "binary":
      if (expr.operator === "&&") return Boolean(run(expr.left)) && Boolean(run(expr.right));
      if (expr.operator === "||") return Boolean(run(expr.left)) || Boolean(run(expr.right));
      if (expr.operator === "==") return isEqualJson(run(expr.left), run(expr.right));
      if (expr.operator === "!=") return !isEqualJson(run(expr.left), run(expr.right));
      return arithmetic(expr.operator, run(expr.left), run(expr.right));
    case "call": {
      if (expr.name === "default") {
        const [value, fallback] = expr.args as [Expr, Expr];
        try {
          return run(value) ?? run(fallback);
        } catch (error) {
          if (error instanceof ExpressionError && error.missing) return run(fallback);
          throw error;
        }
      }
      return FUNCTIONS.get(expr.name)!.run(expr.args.map(run));
    }
  }
}
