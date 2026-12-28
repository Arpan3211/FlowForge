import { Shuffle } from "lucide-react";
import type { NodeUi } from "../ui";

export const transformUi: NodeUi = {
  label: "Transform",
  description: "Builds a new object from earlier data",
  category: "logic",
  icon: Shuffle,
  fields: [{ kind: "pairs", name: "fields", label: "Output fields", itemLabel: "Field", expression: true }],
};
