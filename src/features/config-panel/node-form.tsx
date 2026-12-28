"use client";

import { FormProvider } from "react-hook-form";
import type { WorkflowNode } from "@/domain/workflow/types";
import { useEditorStore } from "@/features/editor/store-context";
import type { NodeDefinition } from "@/nodes/definition";
import { nodeUi } from "@/nodes/ui-registry";
import { ConfigField } from "./config-field";
import { controlClass, describe, FieldShell } from "./field-shell";
import { PolicyFields } from "./policy-fields";
import { useNodeForm } from "./use-node-form";

export function NodeForm({
  node,
  definition,
}: {
  node: WorkflowNode;
  definition: NodeDefinition;
}) {
  const store = useEditorStore();
  const form = useNodeForm(node, definition);
  const ui = nodeUi(node.type);
  const nameError = form.formState.errors.name?.message;

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => event.preventDefault()}
        onBlur={() => store.getState().seal()}
      >
        <header>
          <h2 className="font-medium">{ui.label}</h2>
          <p className="text-xs text-muted-foreground">
            {ui.description}. Referred to as <code>{node.key}</code>.
          </p>
        </header>
        <FieldShell id="node-name" label="Node name" error={nameError}>
          <input
            {...describe("node-name", nameError, undefined)}
            maxLength={100}
            autoComplete="off"
            className={controlClass}
            {...form.register("name")}
          />
        </FieldShell>
        {ui.fields.map((field) => (
          <ConfigField key={field.name} field={field} />
        ))}
        <PolicyFields />
      </form>
    </FormProvider>
  );
}
