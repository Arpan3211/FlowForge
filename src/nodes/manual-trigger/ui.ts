import { MousePointerClick } from "lucide-react";
import type { NodeUi } from "../ui";

export const manualTriggerUi: NodeUi = {
  label: "Manual Trigger",
  description: "Starts the workflow when you press run",
  category: "trigger",
  icon: MousePointerClick,
  fields: [],
};
