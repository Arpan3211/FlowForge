import { defineNode } from "../definition";
import { comparisonSchema } from "../operators";

export const condition = defineNode({
  type: "condition",
  hasInput: true,
  outputs: ["true", "false"],
  configSchema: comparisonSchema,
  defaults: { left: "", operator: "equals", right: "" },
});
