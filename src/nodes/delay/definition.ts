import { z } from "zod";
import { defineNode, SINGLE_OUTPUT } from "../definition";
import { wholeNumber } from "../rules";

export const delay = defineNode({
  type: "delay",
  hasInput: true,
  outputs: SINGLE_OUTPUT,
  configSchema: z.object({ durationMs: wholeNumber(0, 60_000) }),
  defaults: { durationMs: 1000 },
  sample: (config) => ({ waitedMs: config.durationMs ?? null }),
  async simulate({ config, wait }) {
    const durationMs = Number(config.durationMs);
    await wait(durationMs);
    return { output: { waitedMs: durationMs } };
  },
});
