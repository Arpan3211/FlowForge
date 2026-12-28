import { Webhook } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const webhook = defineNode({
  type: "webhook",
  label: "Webhook",
  description: "Starts with a sample payload you edit (simulated)",
  category: "trigger",
  icon: Webhook,
  hasInput: false,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ path: z.string(), samplePayload: z.string() }),
  defaults: { path: "/incoming", samplePayload: '{\n  "email": "ada@example.com"\n}' },
});
