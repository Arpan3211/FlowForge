import { condition } from "./condition/definition";
import type { NodeDefinition } from "./definition";
import { delay } from "./delay/definition";
import { email } from "./email/definition";
import { filter } from "./filter/definition";
import { httpRequest } from "./http-request/definition";
import { manualTrigger } from "./manual-trigger/definition";
import { transform } from "./transform/definition";
import { webhook } from "./webhook/definition";

/** To add a node type: add its folder, list it here and in ui-registry.ts. */
const definitions = [
  manualTrigger,
  webhook,
  httpRequest,
  email,
  condition,
  filter,
  transform,
  delay,
];

export type NodeType = (typeof definitions)[number]["type"];

export const nodeRegistry: ReadonlyMap<string, NodeDefinition> = new Map(
  definitions.map((definition) => [definition.type, definition]),
);
