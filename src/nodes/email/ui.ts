import { Mail } from "lucide-react";
import type { NodeUi } from "../ui";

export const emailUi: NodeUi = {
  label: "Email",
  description: "Pretends to send a message (simulated)",
  category: "action",
  icon: Mail,
  fields: [
    { kind: "text", name: "to", label: "To" },
    { kind: "text", name: "subject", label: "Subject" },
    { kind: "textarea", name: "body", label: "Message", help: "No email is ever sent." },
  ],
};
