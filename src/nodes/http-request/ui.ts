import { Globe } from "lucide-react";
import type { NodeUi } from "../ui";

export const httpRequestUi: NodeUi = {
  label: "HTTP Request",
  description: "Returns a mock response you edit (simulated)",
  category: "action",
  icon: Globe,
  fields: [
    {
      kind: "select",
      name: "method",
      label: "Method",
      options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((v) => ({ value: v, label: v })),
    },
    { kind: "text", name: "url", label: "URL", expression: true },
    { kind: "pairs", name: "headers", label: "Headers", itemLabel: "Header", secret: true, expression: true },
    {
      kind: "code",
      name: "body",
      label: "Request body",
      expression: true,
      visibleWhen: (config) => ["POST", "PUT", "PATCH"].includes(String(config.method)),
    },
    { kind: "number", name: "mockStatus", label: "Mock status code" },
    {
      kind: "code",
      name: "mockBody",
      label: "Mock response body (JSON)",
      help: "Returned instead of calling the URL.",
    },
  ],
};
