"use client";

import { useFormContext, useFormState, useWatch } from "react-hook-form";
import type { FieldSpec } from "@/nodes/ui";
import { cn } from "@/lib/utils";
import { errorAt } from "./errors";
import { controlClass, describe, FieldShell } from "./field-shell";
import type { NodeFormValues } from "./form-values";
import { PairsField } from "./pairs-field";

export const toNumber = (value: unknown) =>
  value === "" || value === null ? null : Number(value);

/** Re-renders only for the fields whose visibility depends on other values. */
export function ConfigField({ field }: { field: FieldSpec }) {
  return field.visibleWhen ? <ConditionalField field={field} /> : <Field field={field} />;
}

function ConditionalField({ field }: { field: FieldSpec }) {
  const { control } = useFormContext<NodeFormValues>();
  const config = useWatch({ control, name: "config" });
  return field.visibleWhen?.(config) ? <Field field={field} /> : null;
}

function Field({ field }: { field: FieldSpec }) {
  return field.kind === "pairs" ? <PairsField field={field} /> : <SingleField field={field} />;
}

function SingleField({ field }: { field: Exclude<FieldSpec, { kind: "pairs" }> }) {
  const { control, register } = useFormContext<NodeFormValues>();
  const { errors } = useFormState({ control, name: `config.${field.name}` });
  const error = errorAt(errors, `config.${field.name}`);
  const id = `config-${field.name}`;
  const shared = { ...describe(id, error, field.help), className: controlClass };
  const path = `config.${field.name}` as const;

  return (
    <FieldShell id={id} label={field.label} error={error} help={field.help}>
      {field.kind === "select" ? (
        <select {...shared} {...register(path)}>
          {field.options.map((option) => (
            <option key={option.value} value={option.value} className="bg-popover">
              {option.label}
            </option>
          ))}
        </select>
      ) : field.kind === "number" ? (
        <input {...shared} type="number" {...register(path, { setValueAs: toNumber })} />
      ) : field.kind === "text" ? (
        <input {...shared} autoComplete="off" {...register(path)} />
      ) : (
        <textarea
          {...shared}
          rows={4}
          spellCheck={field.kind !== "code"}
          className={cn(controlClass, field.kind === "code" && "font-mono text-xs")}
          {...register(path)}
        />
      )}
    </FieldShell>
  );
}
