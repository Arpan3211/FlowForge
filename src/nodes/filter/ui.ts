import { Filter } from "lucide-react";
import { comparisonFields } from "../comparison-fields";
import type { NodeUi } from "../ui";

export const filterUi: NodeUi = {
  label: "Filter",
  description: "Keeps the list items that match",
  category: "logic",
  icon: Filter,
  fields: [
    { kind: "text", name: "list", label: "List" },
    ...comparisonFields,
  ],
};
