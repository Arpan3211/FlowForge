"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { useEditorStore } from "@/features/editor/store-context";
import type { WorkflowNode } from "@/domain/workflow/types";
import type { NodeDefinition } from "@/nodes/definition";
import { formSchema, toFormValues, toPatch, type NodeFormValues } from "./form-values";

/**
 * Keeps a form and one node in step. Typing writes to the graph; undo and redo
 * write back to the form. Each direction ignores its own echo.
 */
export function useNodeForm(node: WorkflowNode, definition: NodeDefinition) {
  const store = useEditorStore();
  const form = useForm<NodeFormValues>({
    defaultValues: toFormValues(node, definition),
    resolver: zodResolver(formSchema(definition)) as unknown as Resolver<NodeFormValues>,
    mode: "onChange",
  });
  /** The node content the form currently reflects. */
  const shown = useRef(node);

  useEffect(() => {
    // Subscribing in an effect is safe; the warning is about memoizing watch().
    // eslint-disable-next-line react-hooks/incompatible-library
    const subscription = form.watch((_, { name }) => {
      // A reset has no field name; only the user's own changes are written.
      if (!name) return;
      store.getState().updateNode(node.id, toPatch(form.getValues()));
      shown.current = store.getState().graph.nodes[node.id] ?? shown.current;
      // Rules such as "required unless" involve more than the edited field.
      void form.trigger();
    });
    void form.trigger();
    return () => subscription.unsubscribe();
  }, [form, store, node.id]);

  useEffect(() => {
    const last = shown.current;
    shown.current = node;
    // Moving a node changes the object but nothing the form shows.
    if (
      last.name === node.name &&
      last.config === node.config &&
      last.policy === node.policy
    ) {
      return;
    }
    form.reset(toFormValues(node, definition));
    void form.trigger();
  }, [node, definition, form]);

  return form;
}
