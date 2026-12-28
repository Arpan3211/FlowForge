import { condition } from "./condition";
import type { NodeDefinition } from "./definition";
import { delay } from "./delay";
import { email } from "./email";
import { filter } from "./filter";
import { httpRequest } from "./http-request";
import { manualTrigger } from "./manual-trigger";
import { transform } from "./transform";
import { webhook } from "./webhook";

/** To add a node type, write its file and list it here. */
const definitions: NodeDefinition[] = [
  manualTrigger,
  webhook,
  httpRequest,
  email,
  condition,
  filter,
  transform,
  delay,
];

export const nodeRegistry: ReadonlyMap<string, NodeDefinition> = new Map(
  definitions.map((definition) => [definition.type, definition]),
);
