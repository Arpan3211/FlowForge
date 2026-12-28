import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";
import { comparisonShape, requireRight } from "../operators";
import { requiredText } from "../rules";

export const filter = defineNode({
  type: "filter",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z
    .object({ list: requiredText("Enter the list to filter"), ...comparisonShape })
    .superRefine(requireRight),
  defaults: { list: "", left: "", operator: "equals", right: "" },
});
