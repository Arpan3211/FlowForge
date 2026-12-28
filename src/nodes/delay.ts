import { Timer } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const delay = defineNode({
  type: "delay",
  label: "Delay",
  description: "Waits before continuing",
  category: "logic",
  icon: Timer,
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ durationMs: z.int().min(0).max(60_000) }),
  defaults: { durationMs: 1000 },
});
