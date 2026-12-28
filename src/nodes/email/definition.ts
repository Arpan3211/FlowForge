import { z } from "zod";
import { defineNode, textOf, SINGLE_OUTPUT } from "../definition";
import { emailAddress, requiredText, templateText } from "../rules";

export const email = defineNode({
  type: "email",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({
    to: emailAddress,
    subject: requiredText("Enter a subject"),
    body: templateText,
  }),
  defaults: { to: "", subject: "", body: "" },
  sample: (config, resolve) => ({
    sent: true,
    to: resolve(textOf(config.to)),
    subject: resolve(textOf(config.subject)),
  }),
});
