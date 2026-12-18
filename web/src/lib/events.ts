
import {
  EVENT_TYPES,
  evaluate,
  type AppEvent,
  type EvalResult,
  type EventPayload,
  type EventType,
  type FsmConfig,
  type JobRow,
} from "./fsm";

export type StoredEvent = AppEvent;

export interface EventInsert {
  job_id: string;
  event_type: string;
  payload: EventPayload;
  client_nonce: string;
  client_ts: number;
}

export interface EventStore {

  insertIgnore(key: string, row: StoredEvent): Promise<boolean>;
  listEvents(jobId: string): Promise<AppEvent[]>;
  getJob(jobId: string): Promise<JobRow | null>;
}

export class InvalidEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidEventError";
  }
}

export function idempotencyKey(jobId: string, eventType: string, clientNonce: string): string {
  return `${jobId}:${eventType}:${clientNonce}`;
}

export function assertEventType(raw: string): EventType {
  const t = EVENT_TYPES.find((e) => e === raw);
  if (t === undefined) {

    throw new InvalidEventError(`evento fuera de enum: ${raw}`);
  }
  return t;
}

export async function appendEvent(
  store: EventStore,
  insert: EventInsert,
  nowMs: number,
  config: FsmConfig,
): Promise<{ inserted: boolean; state: EvalResult; jobId: string }> {
  const eventType = assertEventType(insert.event_type);
  if (!/^(H\d{2}|J\d{3})$/.test(insert.job_id)) {
    throw new InvalidEventError(`job_id no válido: ${insert.job_id}`);
  }
  if (insert.client_nonce.length === 0) {
    throw new InvalidEventError("client_nonce vacío");
  }
  if (typeof insert.client_ts !== "number" || !Number.isFinite(insert.client_ts) || Math.abs(insert.client_ts) > 8.64e15) {
    throw new InvalidEventError("marca de tiempo no válida");
  }

  // payload is jsonb — no DB constraint can help here. The FSM's ratio and
  // haversine math must never see m3 <= 0 or non-finite coords: a negative
  // declared flips the mismatch ratio negative (never disputes) and an
  // Infinity lat makes haversine NaN (never hits the geofence). Mirrors the
  // jobs.declared_m3 > 0 check in schema.sql.
  const m3 = insert.payload.m3;
  if (m3 !== undefined && m3 !== null &&
      (typeof m3 !== "number" || !Number.isFinite(m3) || m3 <= 0)) {
    throw new InvalidEventError("volumen no válido: m3 debe ser > 0 o null");
  }
  for (const key of ["lat", "lng"] as const) {
    const v = insert.payload[key];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v))) {
      throw new InvalidEventError(`${key} no válido: se requiere un número finito`);
    }
  }
  // Check job existence before insert so unknown IDs return 400 instead of hitting the FK constraint.
  const job = await store.getJob(insert.job_id);
  if (job === null) throw new InvalidEventError(`trabajo desconocido: ${insert.job_id}`);

  const key = idempotencyKey(insert.job_id, eventType, insert.client_nonce);
  const inserted = await store.insertIgnore(key, {
    idempotency_key: key,
    job_id: insert.job_id,
    event_type: eventType,
    payload: insert.payload,
    client_ts: insert.client_ts,
    server_ts: nowMs,
  });
  const events = await store.listEvents(insert.job_id);
  return { inserted, state: evaluate(job, events, nowMs, config), jobId: insert.job_id };
}
