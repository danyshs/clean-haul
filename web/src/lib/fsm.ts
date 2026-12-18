
import { haversineM, type Coord } from "./geo";

export const MISMATCH_MAX_RATIO = 0.15;
export const STALE_AFTER_MS = 12 * 60 * 60 * 1000;

export type EventType = "picked_up" | "arrival_ping" | "plant_ack" | "dropoff_gps";
export const EVENT_TYPES: readonly EventType[] = [
  "picked_up",
  "arrival_ping",
  "plant_ack",
  "dropoff_gps",
];

export type JobState = "Requested" | "Pendiente de PTAR" | "Verified" | "Disputed";

export type Badge =
  | "self_attested"
  | "driver_offline"
  | "whatsapp_no_pin"
  | "disputed_recovered";

export type AckSource = "ptar_pin" | "whatsapp_sandbox";

export interface EventPayload {
  m3?: number | null;
  lat?: number;
  lng?: number;
  pin?: string;
  pin_ok?: boolean;
  source?: AckSource;
  device_gps?: Coord;
}

export interface JobRow {
  job_id: string;
  property_id: string;
  hauler_id: string;
  ptar_id: string;
  declared_m3: number | null;
  plate: string;
  created_at: number;
}

export interface AppEvent {
  idempotency_key: string;
  job_id: string;
  event_type: EventType;
  payload: EventPayload;
  client_ts: number;
  server_ts: number;
}

export interface FsmConfig {
  ptarCoord: Coord;
  geofenceRadiusM: number;
  mismatchMaxRatio: number;
  staleAfterMs: number;

  sameOperator: (job: JobRow) => boolean;
}

export type DisputeReason = "geofence" | "mismatch";

export interface EvalResult {
  state: JobState;
  dispute_reason?: DisputeReason;
  declared_m3: number | null;
  received_m3: number | null;

  unknown_volume: boolean;
  badges: Badge[];
}

export function staleWarning(
  state: JobState,
  pickedTsMs: number | null,
  arrivals: number,
  nowMs: number,
  staleAfterMs: number = STALE_AFTER_MS,
): boolean {
  return (
    state === "Pendiente de PTAR" &&
    pickedTsMs !== null &&
    arrivals === 0 &&
    nowMs - pickedTsMs > staleAfterMs
  );
}

function mismatchRatio(declared: number, received: number): number {
  return Math.abs(declared - received) / declared;
}

export function evaluate(
  job: JobRow,
  events: AppEvent[],
  nowMs: number,
  config: FsmConfig,
): EvalResult {

  void nowMs;

  const ordered = [...events].sort((a, b) => a.server_ts - b.server_ts);

  let declared: number | null = job.declared_m3;
  let pickedTs: number | null = null;
  let arrivals = 0;
  let farEver = false;
  let mismatchEver = false;
  let received: number | null = null;
  let lastAckSource: AckSource | null = null;
  let hasDriverEventAfterPickup = false;

  for (const e of ordered) {
    switch (e.event_type) {
      case "picked_up":

        declared = e.payload.m3 ?? declared;
        pickedTs = e.server_ts;
        break;
      case "arrival_ping":
        arrivals += 1;
        hasDriverEventAfterPickup = true;
        break;
      case "dropoff_gps":
        if (e.payload.lat !== undefined && e.payload.lng !== undefined) {
          const far =
            haversineM(
              { lat: e.payload.lat, lng: e.payload.lng },
              config.ptarCoord,
            ) > config.geofenceRadiusM;
          farEver = farEver || far;
        }
        hasDriverEventAfterPickup = true;
        break;
      case "plant_ack": {
        if (e.payload.pin_ok === false && e.payload.source === "ptar_pin") break;
        received = e.payload.m3 ?? null;
        lastAckSource = e.payload.source ?? null;
        if (declared !== null && e.payload.m3 != null) {
          mismatchEver =
            mismatchEver || mismatchRatio(declared, e.payload.m3) > config.mismatchMaxRatio;
        }
        break;
      }
    }
  }

  if (declared !== null && received !== null) {
    const ratio = mismatchRatio(declared, received);
    if (ratio > config.mismatchMaxRatio) {

      return { state: "Disputed", declared_m3: declared, received_m3: received, unknown_volume: false, badges: [], dispute_reason: "mismatch" };
    }

    const badges: Badge[] = [];
    if (config.sameOperator(job)) badges.push("self_attested");
    if (!hasDriverEventAfterPickup) badges.push("driver_offline");
    if (lastAckSource === "whatsapp_sandbox") badges.push("whatsapp_no_pin");
    if (farEver || mismatchEver) badges.push("disputed_recovered");
    return { state: "Verified", declared_m3: declared, received_m3: received, unknown_volume: false, badges };
  }

  const unknownVolume = received !== null && declared === null;
  if (unknownVolume) {

    return { state: "Pendiente de PTAR", declared_m3: null, received_m3: received, unknown_volume: true, badges: [] };
  }

  if (farEver) {

    return { state: "Disputed", declared_m3: declared, received_m3: null, unknown_volume: false, badges: [], dispute_reason: "geofence" };
  }

  if (pickedTs !== null) {

    return { state: "Pendiente de PTAR", declared_m3: declared, received_m3: null, unknown_volume: false, badges: [] };
  }

  return { state: "Requested", declared_m3: declared, received_m3: null, unknown_volume: false, badges: [] };
}

export function lastPickedTs(events: AppEvent[]): number | null {
  let ts: number | null = null;
  for (const e of events) {
    if (e.event_type === "picked_up" && (ts === null || e.server_ts > ts)) {
      ts = e.server_ts;
    }
  }
  return ts;
}

export function lastValidAckTs(events: AppEvent[]): number | null {
  let ts: number | null = null;
  for (const e of events) {
    if (e.event_type !== "plant_ack") continue;
    if (e.payload.pin_ok === false && e.payload.source === "ptar_pin") continue;
    if (ts === null || e.server_ts > ts) ts = e.server_ts;
  }
  return ts;
}

export function countArrivals(events: AppEvent[]): number {
  return events.filter((e) => e.event_type === "arrival_ping").length;
}
