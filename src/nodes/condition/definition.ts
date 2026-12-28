import { z } from "zod";
import { defineNode, textOf } from "../definition";
import {
  compare,
  comparisonShape,
  isUnary,
  operatorSchema,
  requireRight,
  unaryInactiveKeys,
} from "../operators";

export const condition = defineNode({
  type: "condition",
  hasInput: true,
  inactiveKeys: unaryInactiveKeys,
  outputs: ["true", "false"],
  configSchema: z.object(comparisonShape).superRefine(requireRight),
  defaults: { left: "", operator: "equals", right: "" },
  sample: () => ({ result: true }),
  simulate({ config, resolve }) {
    const operator = operatorSchema.parse(config.operator);
    const left = resolve(textOf(config.left));
    const right = isUnary(operator) ? null : resolve(textOf(config.right));
    const result = compare(operator, left, right);
    return { output: { result }, port: result ? "true" : "false" };
  },
});
