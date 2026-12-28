import { MousePointerClick } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const manualTrigger = defineNode({
  type: "manual_trigger",
  label: "Manual Trigger",
  description: "Starts the workflow when you press run",
  category: "trigger",
  icon: MousePointerClick,
  hasInput: false,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({}),
  defaults: {},
});
