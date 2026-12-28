import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";

export const httpRequest = defineNode({
  type: "http_request",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  headerKeys: ["headers"],
  configSchema: z.object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: z.string(),
    headers: z.array(z.object({ name: z.string(), value: z.string() })),
    body: z.string(),
    mockStatus: z.int().min(100).max(599),
    mockBody: z.string(),
  }),
  defaults: {
    method: "GET",
    url: "https://api.example.com",
    headers: [],
    body: "",
    mockStatus: 200,
    mockBody: '{\n  "ok": true\n}',
  },
});
