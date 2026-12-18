
import type { Coord } from "../lib/geo";
import {
  MISMATCH_MAX_RATIO,
  STALE_AFTER_MS,
  type AppEvent,
  type EventPayload,
  type FsmConfig,
  type JobRow,
} from "../lib/fsm";
import {
  DEMO_PICKUP_GPS,
  DEMO_PIN,
  DISPUTE_DROPOFF,
  GEOFENCE_RADIUS_M,
  PTAR_COORD,
} from "./locality";

export interface Entity {
  id: string;
  kind: "property" | "hauler" | "ptar";
  name: string;
  corporate_group_id: string | null;
  plate: string | null;
}

export const ENTITIES: Entity[] = [
  { id: "ent_brisa", kind: "property", name: "Hotel Brisa del Estero", corporate_group_id: null, plate: null },
  { id: "ent_cabinas", kind: "property", name: "Cabinas Estero Azul", corporate_group_id: null, plate: null },
  { id: "ent_coralillo", kind: "property", name: "Soda Coralillo", corporate_group_id: null, plate: null },
  { id: "ent_palmeras", kind: "property", name: "Condominio Palmeras", corporate_group_id: null, plate: null },
  { id: "ent_cisternas", kind: "hauler", name: "Cisternas Verdes", corporate_group_id: null, plate: "SAMPLE-104" },
  { id: "ent_hidricos", kind: "hauler", name: "Servicios Hidricos Nicoya", corporate_group_id: "grp_hidricos", plate: "SAMPLE-210" },
  { id: "ent_chorotega", kind: "ptar", name: "PTAR Chorotega Norte", corporate_group_id: null, plate: null },
  { id: "ent_hidricos_ptar", kind: "ptar", name: "PTAR Servicios Hidricos Nicoya", corporate_group_id: "grp_hidricos", plate: null },
];

export function entityById(id: string): Entity | undefined {
  return ENTITIES.find((e) => e.id === id);
}

export function makeCanonicalJobs(t0: number): JobRow[] {
  const job = (
    job_id: string,
    property_id: string,
    hauler_id: string,
    ptar_id: string,
    declared_m3: number | null,
    plate: string,
  ): JobRow => ({ job_id, property_id, hauler_id, ptar_id, declared_m3, plate, created_at: t0 });
  return [
    job("H01", "ent_brisa", "ent_cisternas", "ent_chorotega", 4.5, "SAMPLE-104"),
    job("H02", "ent_cabinas", "ent_hidricos", "ent_hidricos_ptar", 3.0, "SAMPLE-210"),

    job("H03", "ent_coralillo", "ent_cisternas", "ent_chorotega", null, "SAMPLE-312"),

    job("H04", "ent_coralillo", "ent_cisternas", "ent_chorotega", 4.5, "SAMPLE-104"),

    job("H05", "ent_palmeras", "ent_cisternas", "ent_chorotega", 5.0, "SAMPLE-418"),

    job("H06", "ent_brisa", "ent_cisternas", "ent_chorotega", 6.0, "SAMPLE-522"),
  ];
}

export function isSameOperator(haulerId: string, ptarId: string): boolean {
  const h = entityById(haulerId);
  const p = entityById(ptarId);
  if (!h || !p) return false;
  if (h.id === p.id) return true;
  return (
    h.corporate_group_id !== null &&
    p.corporate_group_id !== null &&
    h.corporate_group_id === p.corporate_group_id
  );
}

export function defaultFsmConfig(): FsmConfig {
  return {
    ptarCoord: PTAR_COORD,
    geofenceRadiusM: GEOFENCE_RADIUS_M,
    mismatchMaxRatio: MISMATCH_MAX_RATIO,
    staleAfterMs: STALE_AFTER_MS,
    sameOperator: (job) => isSameOperator(job.hauler_id, job.ptar_id),
  };
}

interface ScenarioStep {
  offsetMs: number;
  event_type: AppEvent["event_type"];
  payload: EventPayload;
  nonce: string;
}

const MIN = 60 * 1000;

function build(jobId: string, steps: ScenarioStep[], t0: number): AppEvent[] {
  return steps.map((s) => ({
    idempotency_key: `${jobId}:${s.event_type}:${s.nonce}`,
    job_id: jobId,
    event_type: s.event_type,
    payload: s.payload,
    client_ts: t0 + s.offsetMs,
    server_ts: t0 + s.offsetMs,
  }));
}

export function scenario1Events(t0: number): AppEvent[] {
  return build("H01", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: 4.5, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s1_pick",
    },
    {
      offsetMs: 30 * MIN,
      event_type: "dropoff_gps",
      payload: { lat: PTAR_COORD.lat, lng: PTAR_COORD.lng },
      nonce: "s1_drop",
    },
    {
      offsetMs: 45 * MIN,
      event_type: "plant_ack",
      payload: { m3: 4.4, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
      nonce: "s1_ack",
    },
  ], t0);
}

export function scenario2Events(t0: number): AppEvent[] {
  return build("H01", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: 4.5, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s2_pick",
    },
    {
      offsetMs: 50 * MIN,
      event_type: "plant_ack",
      payload: { m3: 4.4, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
      nonce: "s2_ack",
    },
  ], t0);
}

export function scenario3Events(t0: number): AppEvent[] {
  return build("H03", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: null, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s3_pick",
    },
    {
      offsetMs: 40 * MIN,
      event_type: "plant_ack",
      payload: { m3: 3.1, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
      nonce: "s3_ack",
    },
  ], t0);
}

export function scenario4Events(t0: number): AppEvent[] {
  return build("H04", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: 4.5, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s4_pick",
    },
    {
      offsetMs: 30 * MIN,
      event_type: "dropoff_gps",
      payload: { lat: DISPUTE_DROPOFF.lat, lng: DISPUTE_DROPOFF.lng },
      nonce: "s4_drop",
    },
  ], t0);
}

export function scenario4RecoveredEvents(t0: number): AppEvent[] {
  return [
    ...scenario4Events(t0),
    ...build("H04", [
      {
        offsetMs: 90 * MIN,
        event_type: "plant_ack",
        payload: { m3: 4.4, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
        nonce: "s4_ack",
      },
    ], t0),
  ];
}

export function scenario5Events(t0: number): AppEvent[] {
  return build("H05", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: 5.0, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s5_pick",
    },
    {
      offsetMs: 60 * MIN,
      event_type: "plant_ack",
      payload: { m3: 5.0, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
      nonce: "s5_ack",
    },
  ], t0);
}

export function scenario6Events(t0: number): AppEvent[] {
  return build("H02", [
    {
      offsetMs: 0,
      event_type: "picked_up",
      payload: { m3: 3.0, lat: DEMO_PICKUP_GPS.lat, lng: DEMO_PICKUP_GPS.lng },
      nonce: "s6_pick",
    },
    {
      offsetMs: 40 * MIN,
      event_type: "plant_ack",
      payload: { m3: 2.9, pin: DEMO_PIN, pin_ok: true, source: "ptar_pin" },
      nonce: "s6_ack",
    },
  ], t0);
}

export const DEVICE_GPS_WATERLOO: Coord = { lat: 43.46, lng: -80.52 };

export function nextJobCode(takenJobIds: string[]): string {
  for (let n = 101; n <= 999; n++) {
    const code = `J${String(n).padStart(3, "0")}`;
    if (!takenJobIds.includes(code)) return code;
  }
  throw new Error("J-code space exhausted");
}

const CANONICAL_SCENARIO: Record<string, number> = {
  H01: 1,
  H02: 6,
  H03: 3,
  H04: 4,
  H05: 5,
};

export function cloneScenario(
  seedJobId: string,
  takenJobIds: string[],
  t0: number,
): { job: JobRow; events: AppEvent[] } {
  const jobs = makeCanonicalJobs(t0);
  const seed = jobs.find((j) => j.job_id === seedJobId) ?? jobs[0];
  if (!seed) throw new Error("no seed jobs");
  const job: JobRow = { ...seed, job_id: nextJobCode(takenJobIds), created_at: t0 };
  const scenarioNum = CANONICAL_SCENARIO[seedJobId];
  const sourceEvents = scenarioNum !== undefined ? (SCENARIO_EVENTS[scenarioNum]?.(t0) ?? []) : [];
  const events = sourceEvents.map((e, i) => ({
    ...e,
    job_id: job.job_id,
    idempotency_key: `${job.job_id}:${e.event_type}:mint${i}`,
  }));
  return { job, events };
}

export const SCENARIO_EVENTS: Record<number, (t0: number) => AppEvent[]> = {
  1: scenario1Events,
  2: scenario2Events,
  3: scenario3Events,
  4: scenario4Events,
  5: scenario5Events,
  6: scenario6Events,
};
