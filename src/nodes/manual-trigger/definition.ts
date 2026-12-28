import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";

export const manualTrigger = defineNode({
  type: "manual_trigger",
  hasInput: false,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({}),
  defaults: {},
  sample: () => ({}),
  simulate: () => ({ output: {} }),
});
