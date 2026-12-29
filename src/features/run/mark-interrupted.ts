import type { WorkflowRepository } from "@/data/repository";
import type { RunMeta } from "@/domain/simulator/history";
import { isRunLocked } from "./locks";

/**
 * A stored "running" run whose lock nobody holds was left by a closed tab. The
 * status is read again after the lock check: a tab saves a run's result before
 * releasing its lock, so a run that has just finished is not overwritten.
 */
export async function markInterrupted(
  repository: WorkflowRepository,
  workflowId: string,
  { except, isLocked = isRunLocked }: {
    except?: string | undefined;
    isLocked?: (runId: string) => Promise<boolean>;
  } = {},
): Promise<RunMeta[]> {
  // A store shared between devices knows better than this browser's locks.
  if (repository.decidesInterrupted) return repository.listRuns(workflowId);
  const running = (run: RunMeta) => run.status === "running" && run.id !== except;
  const runs = await repository.listRuns(workflowId);
  const free = new Set<string>();
  for (const run of runs.filter(running)) {
    if (!(await isLocked(run.id))) free.add(run.id);
  }
  if (free.size === 0) return runs;

  const current = await repository.listRuns(workflowId);
  for (const run of current.filter(running)) {
    if (!free.has(run.id)) continue;
    run.status = "interrupted";
    await repository.setRunStatus(workflowId, run.id, "interrupted");
  }
  return current;
}

export async function markAllInterrupted(repository: WorkflowRepository): Promise<void> {
  for (const { id } of await repository.list()) await markInterrupted(repository, id);
}
