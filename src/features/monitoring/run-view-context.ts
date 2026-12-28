import { createContext } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { RunState } from "@/domain/simulator/run-log";

/** The run state at the replay position. Node cards subscribe to their own. */
export const RunViewContext = createContext<StoreApi<RunState> | null>(null);
