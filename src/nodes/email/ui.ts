import { Mail } from "lucide-react";
import type { NodeUi } from "../ui";

export const emailUi: NodeUi = {
  label: "Email",
  description: "Pretends to send a message (simulated)",
  category: "action",
  icon: Mail,
  fields: [
    { kind: "text", name: "to", label: "To", expression: true },
    { kind: "text", name: "subject", label: "Subject", expression: true },
    { kind: "textarea", name: "body", label: "Message", expression: true, help: "No email is ever sent." },
  ],
};
