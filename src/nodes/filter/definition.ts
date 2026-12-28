import { defineNode, SINGLE_OUTPUT } from "../definition";
import { comparisonSchema } from "../operators";

export const filter = defineNode({
  type: "filter",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: comparisonSchema.extend({ list: comparisonSchema.shape.left }),
  defaults: { list: "", left: "", operator: "equals", right: "" },
});
