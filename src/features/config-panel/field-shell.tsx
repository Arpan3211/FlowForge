import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

export const controlClass =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/** Props that tie a control to its label, help and error. */
export const describe = (id: string, error: string | undefined, help: string | undefined) => ({
  id,
  "aria-invalid": Boolean(error),
  "aria-describedby":
    [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(" ") || undefined,
});

interface Props {
  id: string;
  label: string;
  error?: string | undefined;
  help?: string | undefined;
  children: ReactNode;
}

export function FieldShell({ id, label, error, help, children }: Props) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
