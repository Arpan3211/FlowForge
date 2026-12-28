import { z } from "zod";
import { asText } from "@/domain/expressions/functions";
import { RunFailure } from "@/domain/simulator/types";
import { isEqualJson } from "@/domain/workflow/equal";
import type { Json } from "@/domain/workflow/types";
import { requiredText, templateText } from "./rules";

export const operatorSchema = z.enum([
  "equals",
  "notEquals",
  "contains",
  "greaterThan",
  "lessThan",
  "isEmpty",
  "isNotEmpty",
]);

export type Operator = z.infer<typeof operatorSchema>;

/** These look only at the left value. */
export const isUnary = (operator: unknown) =>
  operator === "isEmpty" || operator === "isNotEmpty";

export const unaryInactiveKeys = (config: { operator?: unknown }) =>
  isUnary(config.operator) ? ["right"] : [];

export const comparisonShape = {
  left: requiredText("Enter a value to compare"),
  operator: operatorSchema,
  right: templateText,
};

export function requireRight(
  { operator, right }: { operator: Operator; right: string },
  ctx: z.RefinementCtx,
) {
  if (!isUnary(operator) && right.trim() === "") {
    ctx.addIssue({ code: "custom", path: ["right"], message: "Enter a value to compare with" });
  }
}

const isScalar = (value: Json) => value !== null && typeof value !== "object";

/** Settings are typed as text, so the text "5" equals the number 5. */
const same = (a: Json, b: Json) =>
  isEqualJson(a, b) || (isScalar(a) && isScalar(b) && asText(a) === asText(b));

function toNumber(value: Json): number {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof number === "number" && Number.isFinite(number)) return number;
  throw new RunFailure("INVALID_INPUT", "Only numbers can be compared by size.");
}

function isEmpty(value: Json): boolean {
  if (value === null || value === "") return true;
  return typeof value === "object" && Object.keys(value).length === 0;
}

export function compare(operator: Operator, left: Json, right: Json): boolean {
  switch (operator) {
    case "equals":
      return same(left, right);
    case "notEquals":
      return !same(left, right);
    case "contains":
      if (Array.isArray(left)) return left.some((entry) => same(entry, right));
      if (typeof left === "string") return left.includes(asText(right));
      throw new RunFailure("INVALID_INPUT", "Only text or a list can contain something.");
    case "greaterThan":
      return toNumber(left) > toNumber(right);
    case "lessThan":
      return toNumber(left) < toNumber(right);
    case "isEmpty":
      return isEmpty(left);
    case "isNotEmpty":
      return !isEmpty(left);
  }
}
