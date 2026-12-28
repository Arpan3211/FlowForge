import { z } from "zod";
import { defineNode, textOf, SINGLE_OUTPUT } from "../definition";
import { comparisonShape, requireRight, unaryInactiveKeys } from "../operators";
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
});
