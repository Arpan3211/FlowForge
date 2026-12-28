import { Globe } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";

export const httpRequest = defineNode({
  type: "http_request",
  label: "HTTP Request",
  description: "Returns a mock response you edit (simulated)",
  category: "action",
  icon: Globe,
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: z.string(),
    mockStatus: z.int().min(100).max(599),
    mockBody: z.string(),
  }),
  defaults: {
    method: "GET",
    url: "https://api.example.com",
    mockStatus: 200,
    mockBody: '{\n  "ok": true\n}',
  },
});
