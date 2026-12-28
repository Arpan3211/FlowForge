import { Split } from "lucide-react";
import { comparisonFields } from "../comparison-fields";
import type { NodeUi } from "../ui";

export const conditionUi: NodeUi = {
  label: "Condition",
  description: "Takes the true or false branch",
  category: "logic",
  icon: Split,
  portLabels: { true: "True", false: "False" },
  fields: comparisonFields,
};
