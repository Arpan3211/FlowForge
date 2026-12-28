import { get } from "react-hook-form";

/** The message at a dotted path of React Hook Form's error object. */
export const errorAt = (errors: object, path: string): string | undefined =>
  (get(errors, path) as { message?: string } | undefined)?.message;
