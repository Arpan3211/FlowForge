"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DexieWorkflowRepository } from "./dexie/dexie-repository";
import type { LocalWorkflowRepository, WorkflowRepository } from "./repository";

interface Stores {
  /** Where the work is saved now: this browser, or an account. */
  active: WorkflowRepository;
  /** This browser's own store, whoever is signed in. */
  local: LocalWorkflowRepository;
}

const RepositoryContext = createContext<Stores | null>(null);

interface Props {
  children: ReactNode;
  /** Tests pass an in-memory implementation. */
  repository?: LocalWorkflowRepository;
  /** An account's storage, in place of the browser's. */
  account?: WorkflowRepository;
}

export function RepositoryProvider({ children, repository, account }: Props) {
  const [local] = useState(() => repository ?? new DexieWorkflowRepository());
  return (
    <RepositoryContext value={{ active: account ?? local, local }}>{children}</RepositoryContext>
  );
}

function useStores(): Stores {
  const stores = useContext(RepositoryContext);
  if (!stores) throw new Error("RepositoryProvider is missing");
  return stores;
}

export const useRepository = (): WorkflowRepository => useStores().active;
export const useLocalRepository = (): LocalWorkflowRepository => useStores().local;
/** True when the current work is saved to an account. Only for wording. */
export const useInAccount = (): boolean => Boolean(useContext(RepositoryContext)?.active.account);
