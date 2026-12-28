import { isUnary, operatorSchema, type Operator } from "./operators";
import type { FieldSpec } from "./ui";

const LABELS: Record<Operator, string> = {
  equals: "equals",
  notEquals: "does not equal",
  contains: "contains",
  greaterThan: "is greater than",
  lessThan: "is less than",
  isEmpty: "is empty",
  isNotEmpty: "is not empty",
};

export const comparisonFields: readonly FieldSpec[] = [
  { kind: "text", name: "left", label: "Value", expression: true },
  {
    kind: "select",
    name: "operator",
    label: "Operator",
    options: operatorSchema.options.map((value) => ({ value, label: LABELS[value] })),
  },
  {
    kind: "text",
    name: "right",
    label: "Compare with",
    expression: true,
    visibleWhen: (config) => !isUnary(config.operator),
  },
];
