import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";
import { httpUrl, jsonText, namedValues, wholeNumber } from "../rules";

export const httpRequest = defineNode({
  type: "http_request",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  headerKeys: ["headers"],
  configSchema: z.object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: httpUrl,
    headers: namedValues(
      z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, "Enter a header name without spaces"),
      false,
    ),
    body: z.string(),
    mockStatus: wholeNumber(100, 599),
    mockBody: jsonText,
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
