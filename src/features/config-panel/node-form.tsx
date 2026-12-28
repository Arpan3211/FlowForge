"use client";

import { useEffect, useRef } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { executionPolicySchema, workflowNameSchema } from "@/domain/workflow/schema";
import type { WorkflowNode } from "@/domain/workflow/types";
import { DataPanel } from "@/features/data-mapping/data-panel";
import { MappingProvider } from "@/features/data-mapping/mapping-context";
import { SampleOutput } from "@/features/data-mapping/sample-output";
import { useEditorStore } from "@/features/editor/store-context";
import type { NodeDefinition } from "@/nodes/definition";
import { textOf } from "@/nodes/definition";
import { nodeUi } from "@/nodes/ui-registry";
import { ConfigField } from "./config-field";
import { ConnectionsSection } from "./connections-section";
import { controlClass, describe, FieldShell } from "./field-shell";
import { PolicyFields } from "./policy-fields";
import { useFocusRequest } from "./use-focus-request";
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
  const takesData = ui.fields.some((field) => field.expression);
  const listField = ui.fields.find((field) => field.itemsFrom)?.itemsFrom;
  const list = useWatch({
    control: form.control,
    name: (listField ? `config.${listField}` : "config") as `config.${string}`,
  });

  // A blank name or bad policy stays in the form, so publishing must wait.
  const [name, policy] = useWatch({ control: form.control, name: ["name", "policy"] });
  const held = !workflowNameSchema.safeParse(name).success
    ? "name"
    : !executionPolicySchema.safeParse(policy).success
      ? "timeout and retry settings"
      : null;
  useEffect(() => {
    const source = `form:${node.id}`;
    store.getState().setUnwritten(source, held && `The ${held} of “${node.name}” is not saved`);
    return () => store.getState().setUnwritten(source, null);
  }, [store, node.id, node.name, held]);

  const element = useRef<HTMLFormElement>(null);
  useFocusRequest(element, node.id);

  return (
    <FormProvider {...form}>
      <form
        ref={element}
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
        <MappingProvider nodeId={node.id}>
          {takesData && <DataPanel itemsFrom={listField ? textOf(list) : undefined} />}
          {ui.fields.map((field) => (
            <ConfigField key={field.name} field={field} />
          ))}
          <SampleOutput node={node} />
        </MappingProvider>
        <ConnectionsSection node={node} />
        <PolicyFields />
      </form>
    </FormProvider>
  );
}
