import { insideExpression } from "@/domain/expressions/complete";

/** Braces are added unless the cursor is already inside an expression. */
export const insertionFor = (before: string, path: string) =>
  insideExpression(before) ? path : `{{ ${path} }}`;

/** Carries the bare path, so a drop can decide whether to add braces. */
export const PATH_TYPE = "application/x-flowforge-path";
