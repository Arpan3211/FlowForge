import { z } from "zod";
import { asText } from "@/domain/expressions/functions";
import { RunFailure } from "@/domain/simulator/types";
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
  simulate({ config, resolve }) {
    const text = (key: string) => asText(resolve(textOf(config[key])));
    const to = text("to").trim();
    if (!z.email().safeParse(to).success) {
      throw new RunFailure("INVALID_INPUT", `"${to}" is not an email address.`);
    }
    const subject = text("subject");
    return {
      output: { sent: true, to, subject },
      request: { to, subject, body: text("body") },
    };
  },
});
