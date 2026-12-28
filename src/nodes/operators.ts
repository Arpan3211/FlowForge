import { z } from "zod";

export const operatorSchema = z.enum(["equals", "notEquals", "contains", "greaterThan", "lessThan"]);

export const comparisonSchema = z.object({
  left: z.string(),
  operator: operatorSchema,
  right: z.string(),
});
