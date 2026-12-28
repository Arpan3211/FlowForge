"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Scope } from "@/domain/expressions/evaluate";
import { CodeEditor, type CodeEditorHandle } from "./code-editor";
import { FieldFeedback } from "./field-feedback";
import { insertionFor } from "./insertion";
import { useMapping, withItem } from "./mapping-context";

interface Props {
  id: string;
  /** Names the field to screen readers and in "Insert into …". */
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  language?: "json" | undefined;
  invalid?: boolean;
  describedBy?: string | undefined;
  /**
   * For secret values: a plain box instead of an editor, so that hiding and
   * showing it does not replace the element.
   */
  secret?: "hidden" | "shown" | undefined;
  /** The list template whose entries are `item` here. */
  itemsFrom?: string | undefined;
  placeholder?: string;
}

/** A text field that takes `{{ … }}` expressions. */
export function ExpressionInput(props: Props) {
  const { id, label, value, onChange, secret } = props;
  const mapping = useMapping();
  const { setTarget } = mapping;
  const scope: Scope = withItem(mapping.scope, props.itemsFrom);
  const editor = useRef<CodeEditorHandle>(null);
  const password = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  const insert = useCallback((path: string) => {
    const input = password.current;
    if (!input) {
      editor.current?.insert((before) => insertionFor(before, path));
      return;
    }
    const from = input.selectionStart ?? input.value.length;
    const to = input.selectionEnd ?? from;
    const before = input.value.slice(0, from);
    change.current(before + insertionFor(before, path) + input.value.slice(to));
  }, []);
  const claim = () => setTarget({ id, label, insert });

  // A field that goes away must not stay the target.
  useEffect(
    () => () => setTarget((current) => (current?.id === id ? null : current)),
    [id, setTarget],
  );

  const attributes = {
    id,
    "aria-label": label,
    "aria-invalid": props.invalid ? ("true" as const) : ("false" as const),
    ...(props.describedBy && { "aria-describedby": props.describedBy }),
  };

  return (
    <div className="grid min-w-0 gap-1">
      {secret ? (
        <input
          {...attributes}
          ref={password}
          type={secret === "hidden" ? "password" : "text"}
          // Stops password managers offering to store a header value.
          autoComplete="new-password"
          placeholder={props.placeholder}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          value={value}
          onFocus={claim}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <CodeEditor
          ref={editor}
          value={value}
          onChange={onChange}
          onFocus={claim}
          attributes={attributes}
          multiline={props.multiline ?? false}
          language={props.language}
          scope={scope}
          {...(props.placeholder && { placeholder: props.placeholder })}
        />
      )}
      <FieldFeedback text={value} scope={scope} hidePreview={secret === "hidden"} />
    </div>
  );
}
