import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";
import { emailAddress, requiredText } from "../rules";

export const email = defineNode({
  type: "email",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({
    to: emailAddress,
    subject: requiredText("Enter a subject"),
    body: z.string(),
  }),
  defaults: { to: "", subject: "", body: "" },
});
