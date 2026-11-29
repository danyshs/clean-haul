import type { AppEvent, JobRow } from "../src/lib/fsm";
import type { EventStore, StoredEvent } from "../src/lib/events";

export function makeMemStore(jobs: JobRow[], initialEvents: AppEvent[] = []): EventStore {
  const rows = new Map<string, StoredEvent>();
  const jobById = new Map<string, JobRow>(jobs.map((j): [string, JobRow] => [j.job_id, j]));
  for (const e of initialEvents) rows.set(e.idempotency_key, e);
  return {
    async insertIgnore(key, row): Promise<boolean> {
      if (rows.has(key)) return false;
      rows.set(key, row);
      return true;
    },
    async listEvents(jobId: string): Promise<AppEvent[]> {
      const all = [...rows.values()].filter((e) => e.job_id === jobId);
      return all.sort((a, b) => a.server_ts - b.server_ts);
    },
    async getJob(jobId: string): Promise<JobRow | null> {
      return jobById.get(jobId) ?? null;
    },
  };
}
