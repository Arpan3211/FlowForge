import { Shuffle } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const transform = defineNode({
  type: "transform",
  label: "Transform",
  description: "Builds a new object from earlier data",
  category: "logic",
  icon: Shuffle,
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ fields: z.array(z.object({ name: z.string(), value: z.string() })) }),
  defaults: { fields: [] },
});
