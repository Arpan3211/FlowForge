import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";

export const transform = defineNode({
  type: "transform",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ fields: z.array(z.object({ name: z.string(), value: z.string() })) }),
  defaults: { fields: [] },
});
