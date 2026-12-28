import { Split } from "lucide-react";
import { defineNode } from "./definition";
import { comparisonSchema } from "./operators";

export const condition = defineNode({
  type: "condition",
  label: "Condition",
  description: "Takes the true or false branch",
  category: "logic",
  icon: Split,
  hasInput: true,
  outputs: [
    { id: "true", label: "True" },
    { id: "false", label: "False" },
  ],
  configSchema: comparisonSchema,
  defaults: { left: "", operator: "equals", right: "" },
});
