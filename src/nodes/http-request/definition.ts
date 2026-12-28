import { z } from "zod";
import { asText } from "@/domain/expressions/functions";
import { RunFailure } from "@/domain/simulator/types";
import { defineNode, mockJson, parsedJson, textOf, SINGLE_OUTPUT } from "../definition";
import { httpUrl, jsonText, namedValues, templateText, wholeNumber } from "../rules";

export const httpRequest = defineNode({
  type: "http_request",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  headerKeys: ["headers"],
  literalKeys: ["mockBody"],
  inactiveKeys: (config) => (["GET", "DELETE"].includes(textOf(config.method)) ? ["body"] : []),
  configSchema: z.object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: httpUrl,
    headers: namedValues(
      z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, "Enter a header name without spaces"),
      false,
    ),
    body: templateText,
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
  sample: (config) => ({
    status: config.mockStatus ?? null,
    body: parsedJson(config.mockBody),
  }),
  simulate({ config, resolve }) {
    const method = textOf(config.method);
    const url = asText(resolve(textOf(config.url))).trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      throw new RunFailure("INVALID_INPUT", `"${url}" is not a web address.`);
    }
    const rows = Array.isArray(config.headers) ? config.headers : [];
    const headers = rows.flatMap((row) => {
      if (typeof row !== "object" || row === null || Array.isArray(row)) return [];
      return [{ name: textOf(row.name), value: asText(resolve(textOf(row.value))) }];
    });
    const sendsBody = !["GET", "DELETE"].includes(method);
    const body = sendsBody ? asText(resolve(textOf(config.body))) : null;

    const status = Number(config.mockStatus);
    if (status >= 400) {
      throw new RunFailure("HTTP_STATUS", `The mock response has status ${status}.`);
    }
    return {
      output: { status, body: mockJson(config.mockBody, "mock response body") },
      request: { method, url, headers, body },
    };
  },
});
