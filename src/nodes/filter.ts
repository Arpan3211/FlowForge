import { Filter } from "lucide-react";
import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "./definition";
import { comparisonSchema } from "./operators";

export const filter = defineNode({
  type: "filter",
  label: "Filter",
  description: "Keeps the list items that match",
  category: "logic",
  icon: Filter,
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: comparisonSchema.extend({ list: z.string() }),
  defaults: { list: "", left: "", operator: "equals", right: "" },
});
