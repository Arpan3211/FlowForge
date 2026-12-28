"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DexieWorkflowRepository } from "./dexie/dexie-repository";
import type { WorkflowRepository } from "./repository";

const RepositoryContext = createContext<WorkflowRepository | null>(null);

interface Props {
  children: ReactNode;
  /** Tests pass an in-memory implementation. */
  repository?: WorkflowRepository;
}

export function RepositoryProvider({ children, repository }: Props) {
  const [value] = useState(() => repository ?? new DexieWorkflowRepository());
  return <RepositoryContext value={value}>{children}</RepositoryContext>;
}

export function useRepository(): WorkflowRepository {
  const repository = useContext(RepositoryContext);
  if (!repository) throw new Error("RepositoryProvider is missing");
  return repository;
}
