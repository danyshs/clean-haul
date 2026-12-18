
import type { JobState } from "./fsm";
import type { BoardJob } from "./board";
import {
  enqueue,
  flushQueue,
  queueCount,
  type QueuedEvent,
} from "./offline";

export function replayOnRestore(onDone?: () => void): void {
  void replayQueue()
    .catch(() => undefined)
    .finally(() => { onDone?.(); });
}

export type { BoardJob } from "./board";

export interface EventInput {
  job_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  client_nonce: string;
  client_ts: number;
}

export type SubmitOutcome =
  | { ok: true; state: JobState; queued: boolean }
  | { ok: false; reason: "enqueue_failed"; message: string }
  | { ok: false; reason: "rejected"; message: string };

let simulateOffline = false;
let forceSaveFailure = false;

export function setSimulateOffline(v: boolean): void {
  simulateOffline = v;
}
export function getSimulateOffline(): boolean {
  return simulateOffline;
}
export function setForceSaveFailure(v: boolean): void {
  forceSaveFailure = v;
}
export function getForceSaveFailure(): boolean {
  return forceSaveFailure;
}

export async function fetchBoard(): Promise<BoardJob[]> {
  const res = await fetch("/api/jobs", { cache: "no-store" });
  if (!res.ok) throw new Error(`tablero: ${res.status}`);
  const body = (await res.json()) as { jobs: BoardJob[] };
  return body.jobs;
}

export async function fetchJob(jobId: string): Promise<BoardJob | null> {
  const res = await fetch(`/api/jobs?job_id=${encodeURIComponent(jobId)}`, {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`trabajo: ${res.status}`);
  const body = (await res.json()) as { job: BoardJob | null };
  return body.job;
}

let nonceCounter = 0;
export function mintNonce(): string {

  nonceCounter += 1;
  return `n${Date.now().toString(36)}x${nonceCounter.toString(36)}`;
}

async function postEvent(input: EventInput): Promise<Response> {
  return fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function submitEvent(input: EventInput): Promise<SubmitOutcome> {
  const queuedEvent: QueuedEvent = {
    idempotency_key: `${input.job_id}:${input.event_type}:${input.client_nonce}`,
    job_id: input.job_id,
    event_type: input.event_type as QueuedEvent["event_type"],
    payload: input.payload,
    client_nonce: input.client_nonce,
    client_ts: input.client_ts,
    queued_at: Date.now(),
  };

  if (simulateOffline) {
    try {
      await enqueue(queuedEvent);
      return { ok: true, state: "Pendiente de PTAR", queued: true };
    } catch (e) {
      return { ok: false, reason: "enqueue_failed", message: String(e) };
    }
  }

  if (forceSaveFailure) {
    return { ok: false, reason: "enqueue_failed", message: "guardado fallido (demo)" };
  }

  try {
    const res = await postEvent(input);
    if (res.ok) {
      const body = (await res.json()) as { state: JobState };
      return { ok: true, state: body.state, queued: false };
    }

    if (res.status === 403 || res.status === 400) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: "rejected", message: body.error ?? `API ${res.status}` };
    }
    return { ok: false, reason: "enqueue_failed", message: `API ${res.status}` };
  } catch {
    try {
      await enqueue(queuedEvent);
      return { ok: true, state: "Pendiente de PTAR", queued: true };
    } catch (e) {
      return { ok: false, reason: "enqueue_failed", message: String(e) };
    }
  }
}

let inFlightReplay: Promise<number> | null = null;

export async function replayQueue(): Promise<number> {
  if (inFlightReplay !== null) return inFlightReplay;
  inFlightReplay = flushQueue(async (ev) => {
    const res = await postEvent({
      job_id: ev.job_id,
      event_type: ev.event_type,
      payload: ev.payload as Record<string, unknown>,
      client_nonce: ev.client_nonce,
      client_ts: ev.client_ts,
    });
    if (res.ok) return;
    if (res.status === 400 || res.status === 403) return;
    throw new Error(`replay falló con ${res.status}`);
  }).finally(() => {
    inFlightReplay = null;
  });
  return inFlightReplay;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    void replayQueue();
  });
}

// A page OPENED while already online never sees the `online` transition, so
// events queued on a dead line would strand until the next offline→online
// flip (observed live on the deployed app during the rehearsal drill).
// entry-client calls this once per page load; the drain is a no-op on an
// empty queue.
export function drainQueueOnOpen(
  flush: () => Promise<number> = replayQueue,
  isOnline: () => boolean = (): boolean => typeof navigator !== "undefined" && navigator.onLine,
): void {
  if (isOnline()) void flush().catch(() => undefined);
}

export async function currentQueueCount(): Promise<number> {
  return queueCount();
}

let injectedDropoff: { lat: number; lng: number } | null = null;

export function setInjectedDropoff(c: { lat: number; lng: number } | null): void {
  injectedDropoff = c;
}
export function getInjectedDropoff(): { lat: number; lng: number } | null {
  return injectedDropoff;
}
