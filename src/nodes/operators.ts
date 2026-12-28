import { z } from "zod";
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
