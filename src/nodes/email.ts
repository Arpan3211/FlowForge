import { Mail } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const email = defineNode({
  type: "email",
  label: "Email",
  description: "Pretends to send a message (simulated)",
  category: "action",
  icon: Mail,
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ to: z.string(), subject: z.string(), body: z.string() }),
  defaults: { to: "", subject: "", body: "" },
});
