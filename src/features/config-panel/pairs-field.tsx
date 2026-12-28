"use client";

import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useController, useFormContext, useFormState } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { isSensitiveHeader } from "@/domain/workflow/headers";
import type { FieldSpec } from "@/nodes/ui";
import { errorAt } from "./errors";
import { controlClass, describe } from "./field-shell";
import type { NodeFormValues } from "./form-values";

interface Pair {
  name: string;
  value: string;
}

const isPair = (row: unknown): row is Pair =>
  typeof row === "object" && row !== null && "name" in row && "value" in row;

type Spec = Extract<FieldSpec, { kind: "pairs" }>;

export function PairsField({ field: spec }: { field: Spec }) {
  const { control } = useFormContext<NodeFormValues>();
  const { field } = useController({ control, name: `config.${spec.name}` });
  const { errors } = useFormState({ control });
  const rows = Array.isArray(field.value) ? field.value.filter(isPair) : [];

  const update = (index: number, patch: Partial<Pair>) =>
    field.onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{spec.label}</legend>
      {spec.secret && (
        <p className="text-xs text-muted-foreground">
          Saved unencrypted in this browser, so do not enter real secrets. Sensitive headers are
          masked, and left out of exports and the clipboard.
        </p>
      )}
      {rows.map((row, index) => (
        <PairRow
          // Rows shift when one is added or removed. Remounting then stops a
          // "revealed" toggle passing to a different row's secret.
          key={`${rows.length}-${index}`}
          id={`${spec.name}-${index}`}
          label={`${spec.itemLabel} ${index + 1}`}
          row={row}
          masked={Boolean(spec.secret) && isSensitiveHeader(row.name)}
          error={errorAt(errors, `config.${spec.name}.${index}.name`)}
          onChange={(patch) => update(index, patch)}
          onRemove={() => field.onChange(rows.filter((_, i) => i !== index))}
        />
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => field.onChange([...rows, { name: "", value: "" }])}
      >
        <Plus /> Add {spec.itemLabel.toLowerCase()}
      </Button>
    </fieldset>
  );
}

interface RowProps {
  id: string;
  label: string;
  row: Pair;
  masked: boolean;
  error: string | undefined;
  onChange: (patch: Partial<Pair>) => void;
  onRemove: () => void;
}

function PairRow({ id, label, row, masked, error, onChange, onRemove }: RowProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="grid gap-1">
      <div className="flex gap-1">
        <input
          {...describe(`${id}-name`, error, undefined)}
          aria-label={`${label} name`}
          placeholder="Name"
          autoComplete="off"
          className={controlClass}
          value={row.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${label.toLowerCase()}`}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      <div className="flex gap-1">
        <input
          aria-label={`${label} value`}
          placeholder="Value"
          type={masked && !revealed ? "password" : "text"}
          // Stops password managers offering to store a header value.
          autoComplete={masked ? "new-password" : "off"}
          className={controlClass}
          value={row.value}
          onChange={(event) => onChange({ value: event.target.value })}
        />
        {masked && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Show ${label.toLowerCase()} value`}
            aria-pressed={revealed}
            onClick={() => setRevealed(!revealed)}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-name-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
