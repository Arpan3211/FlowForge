import { Timer } from "lucide-react";
import type { NodeUi } from "../ui";

export const delayUi: NodeUi = {
  label: "Delay",
  description: "Waits before continuing",
  category: "logic",
  icon: Timer,
  fields: [{ kind: "number", name: "durationMs", label: "Wait (milliseconds)" }],
};
