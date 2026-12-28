"use client";

import {
  autocompletion,
  completionKeymap,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText, tooltips } from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { complete } from "@/domain/expressions/complete";
import type { Scope } from "@/domain/expressions/evaluate";
import { cn } from "@/lib/utils";
import { insertionFor, PATH_TYPE } from "./insertion";

export interface CodeEditorHandle {
  /** Replaces the selection with text built from what precedes it. */
  insert: (build: (before: string) => string) => void;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  /** Accessible name and state. */
  attributes: Record<string, string>;
  multiline?: boolean;
  language?: "json" | undefined;
  /** Enables expression suggestions. */
  scope?: Scope | undefined;
  placeholder?: string;
  ref?: Ref<CodeEditorHandle>;
}

/** Marks changes coming from React, so they are not reported back. */
const external = Annotation.define<boolean>();

/** A small CodeMirror field. Tab is left alone, so focus can move on. */
export function CodeEditor({ ref, ...options }: Props) {
  const { value, attributes, multiline = false } = options;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  // The editor is created once, so it reads changing props through this.
  const latest = useRef(options);
  const [named] = useState(() => new Compartment());
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    const { value, multiline, language, placeholder } = latest.current;

    const suggest = (context: CompletionContext): CompletionResult | null => {
      const { scope } = latest.current;
      if (!scope) return null;
      const before = context.state.sliceDoc(0, context.pos);
      const found = complete(before, scope, context.state.sliceDoc(context.pos));
      return (
        found && {
          from: found.from,
          options: found.options.map((o) => ({ label: o.label, apply: o.insert, detail: o.detail })),
        }
      );
    };

    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap]),
          autocompletion({ override: [suggest] }),
          // In the body, so the panel's scrolling cannot clip the list.
          tooltips({ parent: document.body }),
          EditorView.lineWrapping,
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          language === "json" ? json() : [],
          placeholder ? placeholderText(placeholder) : [],
          multiline
            ? []
            : EditorState.transactionFilter.of((tr) =>
                tr.newDoc.lines > 1 ? [] : tr,
              ),
          named.of(EditorView.contentAttributes.of(latest.current.attributes)),
          EditorView.domEventHandlers({
            focus: () => latest.current.onFocus?.(),
            drop(event, editor) {
              const path = event.dataTransfer?.getData(PATH_TYPE);
              if (!path) return false;
              event.preventDefault();
              const at = editor.posAtCoords({ x: event.clientX, y: event.clientY }, false);
              const text = insertionFor(editor.state.sliceDoc(0, at), path);
              editor.dispatch({
                changes: { from: at, insert: text },
                selection: { anchor: at + text.length },
              });
              editor.focus();
              return true;
            },
          }),
          EditorView.updateListener.of((update) => {
            const ours = update.transactions.some((tr) => tr.annotation(external));
            if (update.docChanged && !ours) latest.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    return () => view.current?.destroy();
  }, [named]);

  // Undo and reset arrive as a new value.
  useEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.doc.toString() === value) return;
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: external.of(true),
    });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({
      effects: named.reconfigure(EditorView.contentAttributes.of(attributes)),
    });
  }, [attributes, named]);

  useImperativeHandle(
    ref,
    () => ({
      insert(build) {
        const editor = view.current;
        if (!editor) return;
        const { from, to } = editor.state.selection.main;
        const text = build(editor.state.sliceDoc(0, from));
        editor.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        editor.focus();
      },
    }),
    [],
  );

  return (
    <div
      ref={host}
      className={cn(
        "code-field rounded-lg border border-input text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        multiline && "code-field-multiline",
        attributes["aria-invalid"] === "true" && "border-destructive",
      )}
    />
  );
}
