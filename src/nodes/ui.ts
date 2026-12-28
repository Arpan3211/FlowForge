import type { LucideIcon } from "lucide-react";

type Config = Readonly<Record<string, unknown>>;

interface BaseField {
  /** The config key this field edits. */
  readonly name: string;
  readonly label: string;
  readonly help?: string;
  /** Hidden fields keep their value. */
  readonly visibleWhen?: (config: Config) => boolean;
  /** Accepts `{{ … }}`, with suggestions, preview and data insertion. */
  readonly expression?: boolean;
  /** Names the list field whose entries are `item` in this field. */
  readonly itemsFrom?: string;
}

/** The form is generated from these; no node type has its own form code. */
export type FieldSpec = BaseField &
  (
    | { readonly kind: "text" | "textarea" | "code"; readonly placeholder?: string }
    | { readonly kind: "number" }
    | {
        readonly kind: "select";
        readonly options: readonly { readonly value: string; readonly label: string }[];
      }
    | {
        /** Rows of name and value. */
        readonly kind: "pairs";
        readonly itemLabel: string;
        /** Mask values whose name looks secret, and warn about storage. */
        readonly secret?: boolean;
      }
  );

/** How a node type looks. Nothing in src/domain can import this. */
export interface NodeUi {
  readonly label: string;
  readonly description: string;
  readonly category: "trigger" | "action" | "logic";
  readonly icon: LucideIcon;
  readonly fields: readonly FieldSpec[];
  /** Labels for output ports; only shown when there are several. */
  readonly portLabels?: Readonly<Record<string, string>>;
}
