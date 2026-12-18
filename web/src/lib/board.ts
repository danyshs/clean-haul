
import {
  countArrivals,
  evaluate,
  lastPickedTs,
  lastValidAckTs,
  staleWarning,
  type AppEvent,
  type Badge,
  type DisputeReason,
  type FsmConfig,
  type JobRow,
  type JobState,
} from "./fsm";
import type { Entity } from "../config/sampleData";

export interface BoardJob {
  job_id: string;
  property_id: string;
  property_name: string;
  hauler_name: string;
  ptar_name: string;
  plate: string;
  declared_m3: number | null;
  state: JobState;
  received_m3: number | null;
  badges: Badge[];
  dispute_reason: DisputeReason | null;
  stale_warning: boolean;
  created_at: number;
  picked_at: number | null;
  received_at: number | null;
  last_event_at: number | null;
}

function nameOf(entities: Entity[], id: string): string {
  return entities.find((e) => e.id === id)?.name ?? id;
}

export function buildBoard(
  jobs: JobRow[],
  allEvents: AppEvent[],
  entities: Entity[],
  nowMs: number,
  cfg: FsmConfig,
): BoardJob[] {
  const eventsByJob = new Map<string, AppEvent[]>();
  for (const e of allEvents) {
    const list = eventsByJob.get(e.job_id) ?? [];
    list.push(e);
    eventsByJob.set(e.job_id, list);
  }
  const rows: BoardJob[] = jobs.map((job) => {
    const events = (eventsByJob.get(job.job_id) ?? []).sort(
      (a, b) => a.server_ts - b.server_ts,
    );
    const r = evaluate(job, events, nowMs, cfg);
    const stale = staleWarning(r.state, lastPickedTs(events), countArrivals(events), nowMs, cfg.staleAfterMs);
    return {
      job_id: job.job_id,
      property_id: job.property_id,
      property_name: nameOf(entities, job.property_id),
      hauler_name: nameOf(entities, job.hauler_id),
      ptar_name: nameOf(entities, job.ptar_id),
      plate: job.plate,
      declared_m3: r.declared_m3,
      state: r.state,
      received_m3: r.received_m3,
      badges: r.badges,
      dispute_reason: r.dispute_reason ?? null,
      stale_warning: stale,
      created_at: job.created_at,
      picked_at: lastPickedTs(events),
      received_at: lastValidAckTs(events),
      last_event_at: events.length > 0 ? events[events.length - 1]!.server_ts : null,
    };
  });
  return rows.sort((a, b) => {
    const aH = a.job_id[0] === "H" ? 0 : 1;
    const bH = b.job_id[0] === "H" ? 0 : 1;
    return aH !== bH ? aH - bH : a.job_id.localeCompare(b.job_id);
  });
}
