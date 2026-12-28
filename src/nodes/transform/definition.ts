import { z } from "zod";
import { BLOCKED_NAMES } from "@/domain/expressions/limits";
import { defineNode, textOf, SINGLE_OUTPUT } from "../definition";
import { namedValues, requiredText } from "../rules";

export const transform = defineNode({
  type: "transform",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ fields: namedValues(requiredText("Enter a field name"), true) }),
  defaults: { fields: [] },
  sample: (config, resolve) => {
    const rows = Array.isArray(config.fields) ? config.fields : [];
    return Object.fromEntries(
      rows.flatMap((row) => {
        if (typeof row !== "object" || row === null || Array.isArray(row)) return [];
        const name = textOf(row.name);
        if (!name || BLOCKED_NAMES.has(name)) return [];
        return [[name, resolve(textOf(row.value))]];
      }),
    );
  },
  simulate({ config, resolve }) {
    const rows = Array.isArray(config.fields) ? config.fields : [];
    const output = Object.fromEntries(
      rows.flatMap((row) => {
        if (typeof row !== "object" || row === null || Array.isArray(row)) return [];
        const name = textOf(row.name);
        if (!name || BLOCKED_NAMES.has(name)) return [];
        return [[name, resolve(textOf(row.value))]];
      }),
    );
    return { output };
  },
});
