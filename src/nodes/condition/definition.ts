import { z } from "zod";
import { defineNode } from "../definition";
import { comparisonShape, requireRight } from "../operators";

export const condition = defineNode({
  type: "condition",
  hasInput: true,
  outputs: ["true", "false"],
  configSchema: z.object(comparisonShape).superRefine(requireRight),
  defaults: { left: "", operator: "equals", right: "" },
  sample: () => ({ result: true }),
});
