import { z } from "zod";
import { parseTemplate } from "@/domain/expressions/template";

/** Values holding `{{ … }}` are checked after they are resolved, at run time. */
const isTemplate = (value: string) => value.includes("{{");

/** Text that may hold `{{ … }}`; a syntax mistake is reported on the field. */
export const templateText = z.string().superRefine((value, ctx) => {
  const parsed = parseTemplate(value);
  if (!parsed.ok) ctx.addIssue({ code: "custom", message: `Expression: ${parsed.error}` });
});

export const requiredText = (message: string) =>
  templateText.refine((value) => value.trim() !== "", message);

export const jsonText = z.string().refine((value) => {
  if (isTemplate(value)) return true;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}, "Enter valid JSON");

export const httpUrl = requiredText("Enter a URL").refine((value) => {
  if (value.trim() === "" || isTemplate(value)) return true;
  return /^https?:\/\/\S+$/i.test(value);
}, "Start the URL with http:// or https://");

export const emailAddress = requiredText("Enter a recipient").refine(
  (value) =>
    value.trim() === "" || isTemplate(value) || z.email().safeParse(value.trim()).success,
  "Enter a valid email address",
);

export const wholeNumber = (min: number, max: number) => {
  const message = `Enter a whole number from ${min} to ${max}`;
  return z.int(message).min(min, message).max(max, message);
};

/** A list of `{ name, value }` rows with a unique, non-empty name each. */
export const namedValues = (nameRule: z.ZodType<string>, caseSensitive: boolean) =>
  z.array(z.object({ name: nameRule, value: templateText })).superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const name = caseSensitive ? row.name : row.name.toLowerCase();
      if (name && seen.has(name)) {
        ctx.addIssue({ code: "custom", path: [index, "name"], message: "Already used above" });
      }
      seen.add(name);
    });
  });
