import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";
import { namedValues, requiredText } from "../rules";

export const transform = defineNode({
  type: "transform",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ fields: namedValues(requiredText("Enter a field name"), true) }),
  defaults: { fields: [] },
});
