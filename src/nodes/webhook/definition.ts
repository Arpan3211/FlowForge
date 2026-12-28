import { z } from "zod";
import { defineNode, mockJson, parsedJson, SINGLE_OUTPUT } from "../definition";
import { jsonText } from "../rules";

export const webhook = defineNode({
  type: "webhook",
  hasInput: false,
  literalKeys: ["path", "samplePayload"],
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({
    path: z.string().regex(/^\/\S*$/, "Start the path with / and use no spaces"),
    samplePayload: jsonText,
  }),
  defaults: { path: "/incoming", samplePayload: '{\n  "email": "ada@example.com"\n}' },
  sample: (config) => parsedJson(config.samplePayload),
  simulate: ({ config }) => ({ output: mockJson(config.samplePayload, "sample payload") }),
});
