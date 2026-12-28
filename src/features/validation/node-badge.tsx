import { CircleAlert, TriangleAlert } from "lucide-react";
import { plural } from "./issues";

/** Shape and number as well as colour, so it does not rely on colour alone. */
export function NodeBadge({ counts }: { counts: string | undefined }) {
  if (!counts) return null;
  const [errors = 0, warnings = 0] = counts.split(":").map(Number);
  const label = [errors && plural(errors, "error"), warnings && plural(warnings, "warning")]
    .filter(Boolean)
    .join(", ");

  return (
    <span
      title={label}
      className="absolute -top-2 -right-2 flex items-center gap-1 rounded-full border bg-card px-1.5 text-xs"
    >
      {errors > 0 ? (
        <CircleAlert aria-hidden className="size-3.5 text-destructive" />
      ) : (
        <TriangleAlert aria-hidden className="size-3.5 text-amber-600 dark:text-amber-400" />
      )}
      <span aria-hidden>{errors || warnings}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
