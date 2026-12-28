"use client";

import { useFormContext, useFormState } from "react-hook-form";
import { toNumber } from "./config-field";
import { controlClass, describe, FieldShell } from "./field-shell";
import type { NodeFormValues } from "./form-values";

const FIELDS = [
  { key: "timeoutMs", label: "Timeout (ms)" },
  { key: "maxAttempts", label: "Attempts" },
  { key: "backoffMs", label: "Wait between attempts (ms)" },
] as const;

/** Every node type has these, so they are not part of the registry. */
export function PolicyFields() {
  const { control, register } = useFormContext<NodeFormValues>();
  const { errors } = useFormState({ control, name: "policy" });

  return (
    <details className="rounded-lg border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Timeout and retry</summary>
      <div className="mt-2 grid gap-3">
        {FIELDS.map(({ key, label }) => {
          const id = `policy-${key}`;
          const error = errors.policy?.[key]?.message;
          return (
            <FieldShell key={key} id={id} label={label} error={error}>
              <input
                {...describe(id, error, undefined)}
                type="number"
                className={controlClass}
                {...register(`policy.${key}`, { setValueAs: toNumber })}
              />
            </FieldShell>
          );
        })}
      </div>
    </details>
  );
}
