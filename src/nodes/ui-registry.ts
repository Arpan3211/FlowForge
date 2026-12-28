import { CircleHelp } from "lucide-react";
import { conditionUi } from "./condition/ui";
import { delayUi } from "./delay/ui";
import { emailUi } from "./email/ui";
import { filterUi } from "./filter/ui";
import { httpRequestUi } from "./http-request/ui";
import { manualTriggerUi } from "./manual-trigger/ui";
import type { NodeType } from "./registry";
import { transformUi } from "./transform/ui";
import type { NodeUi } from "./ui";
import { webhookUi } from "./webhook/ui";

// `satisfies` makes a missing or misspelt node type a compile error.
const byType = {
  manual_trigger: manualTriggerUi,
  webhook: webhookUi,
  http_request: httpRequestUi,
  email: emailUi,
  condition: conditionUi,
  filter: filterUi,
  transform: transformUi,
  delay: delayUi,
} satisfies Record<NodeType, NodeUi>;

const UNKNOWN: NodeUi = {
  label: "Unknown node type",
  description: "",
  category: "logic",
  icon: CircleHelp,
  fields: [],
};

export const nodeUi = (type: string): NodeUi =>
  Object.hasOwn(byType, type) ? byType[type as NodeType] : UNKNOWN;
