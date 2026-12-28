import type { LucideIcon } from "lucide-react";

/** How a node type looks. Nothing in src/domain can import this. */
export interface NodeUi {
  readonly label: string;
  readonly description: string;
  readonly category: "trigger" | "action" | "logic";
  readonly icon: LucideIcon;
  /** Labels for output ports; only shown when there are several. */
  readonly portLabels?: Readonly<Record<string, string>>;
}
