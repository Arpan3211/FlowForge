import { z } from "zod";
import { RunFailure } from "@/domain/simulator/types";
import { defineNode, textOf, SINGLE_OUTPUT } from "../definition";
import {
  compare,
  comparisonShape,
  isUnary,
  operatorSchema,
  requireRight,
  unaryInactiveKeys,
} from "../operators";
import { requiredText } from "../rules";

export const filter = defineNode({
  type: "filter",
  hasInput: true,
  inactiveKeys: unaryInactiveKeys,
  outputs: SINGLE_OUTPUT,
  configSchema: z
    .object({ list: requiredText("Enter the list to filter"), ...comparisonShape })
    .superRefine(requireRight),
  defaults: { list: "", left: "", operator: "equals", right: "" },
  sample: (config, resolve) => {
    const list = resolve(textOf(config.list));
    const items = Array.isArray(list) ? list : [];
    return { items, count: items.length };
  },
  simulate({ config, resolve }) {
    const list = resolve(textOf(config.list));
    if (!Array.isArray(list)) {
      throw new RunFailure("INVALID_INPUT", "The list to filter is not a list.");
    }
    const operator = operatorSchema.parse(config.operator);
    const items = list.filter((item) =>
      compare(
        operator,
        resolve(textOf(config.left), item),
        isUnary(operator) ? null : resolve(textOf(config.right), item),
      ),
    );
    return { output: { items, count: items.length } };
  },
});
