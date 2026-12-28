"use client";

import { useController, useFormContext, useFormState, useWatch } from "react-hook-form";
import { CodeEditor } from "@/features/data-mapping/code-editor";
import { ExpressionInput } from "@/features/data-mapping/expression-input";
import { textOf } from "@/nodes/definition";
import type { FieldSpec } from "@/nodes/ui";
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
  if (field.kind === "pairs") return <PairsField field={field} />;
  if (field.kind === "code" || field.expression) return <EditorField field={field} />;
  return <SingleField field={field} />;
}

type Single = Exclude<FieldSpec, { kind: "pairs" }>;

function useFieldError(name: string) {
  const { control } = useFormContext<NodeFormValues>();
  const { errors } = useFormState({ control, name: `config.${name}` });
  return errorAt(errors, `config.${name}`);
}

/** CodeMirror, for expressions and JSON. */
function EditorField({ field }: { field: Single }) {
  const { control } = useFormContext<NodeFormValues>();
  const { field: input } = useController({ control, name: `config.${field.name}` });
  const listName = field.itemsFrom ? `config.${field.itemsFrom}` : "config";
  const list = useWatch({ control, name: listName as `config.${string}` });
  const error = useFieldError(field.name);
  const id = `config-${field.name}`;
  const value = textOf(input.value);
  const described = describe(id, error, field.help)["aria-describedby"];
  const shared = {
    value,
    onChange: input.onChange,
    multiline: field.kind !== "text",
    language: field.kind === "code" ? ("json" as const) : undefined,
  };

  return (
    <FieldShell id={id} label={field.label} error={error} help={field.help}>
      {field.expression ? (
        <ExpressionInput
          id={id}
          label={field.label}
          invalid={Boolean(error)}
          describedBy={described}
          itemsFrom={field.itemsFrom ? textOf(list) : undefined}
          {...shared}
        />
      ) : (
        <CodeEditor
          {...shared}
          attributes={{
            id,
            "aria-label": field.label,
            "aria-invalid": String(Boolean(error)),
            ...(described && { "aria-describedby": described }),
          }}
        />
      )}
    </FieldShell>
  );
}

function SingleField({ field }: { field: Single }) {
  const { register } = useFormContext<NodeFormValues>();
  const error = useFieldError(field.name);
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
      ) : field.kind === "textarea" ? (
        <textarea {...shared} rows={4} {...register(path)} />
      ) : (
        <input {...shared} autoComplete="off" {...register(path)} />
      )}
    </FieldShell>
  );
}
