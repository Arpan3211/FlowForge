import { Webhook } from "lucide-react";
import type { NodeUi } from "../ui";

export const webhookUi: NodeUi = {
  label: "Webhook",
  description: "Starts with a sample payload you edit (simulated)",
  category: "trigger",
  icon: Webhook,
  fields: [
    { kind: "text", name: "path", label: "Path" },
    {
      kind: "code",
      name: "samplePayload",
      label: "Sample payload (JSON)",
      help: "A run starts with this. No real request is received.",
    },
  ],
};
