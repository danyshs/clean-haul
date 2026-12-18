import { describe, expect, test } from "bun:test";
import {
  countArrivals,
  evaluate,
  lastPickedTs,
  lastValidAckTs,
  staleWarning,
  STALE_AFTER_MS,
  type AppEvent,
  type EvalResult,
  type FsmConfig,
  type JobRow,
} from "../src/lib/fsm";
import { haversineM } from "../src/lib/geo";
import {
  DEVICE_GPS_WATERLOO,
  ENTITIES,
  defaultFsmConfig,
  makeCanonicalJobs,
  scenario1Events,
  scenario2Events,
  scenario3Events,
  scenario4Events,
  scenario4RecoveredEvents,
  scenario5Events,
  scenario6Events,
  cloneScenario,
} from "../src/config/sampleData";
import { DISPUTE_DROPOFF, GEOFENCE_RADIUS_M, PTAR_COORD, STALE_WARNING_LABEL_ES } from "../src/config/locality";
import { appendEvent, InvalidEventError } from "../src/lib/events";
import { makeMemStore } from "./store";

const T0 = Date.parse("2026-11-28T12:00:00Z");
const NOW = T0 + 2 * 60 * 60 * 1000;
const CFG = defaultFsmConfig();
const JOBS = makeCanonicalJobs(T0);
function job(id: string): JobRow {
  const j = JOBS.find((x) => x.job_id === id);
  if (!j) throw new Error(`missing fixture job ${id}`);
  return j;
}
function ev(id: string, cache: AppEvent[]): EvalResult {
  return evaluate(job(id), cache, NOW, CFG);
}

describe("geo pins", () => {
  test("scenario 4 drop point is ~12.4 km from the PTAR pin", () => {
    const d = haversineM(DISPUTE_DROPOFF, PTAR_COORD);
    expect(d).toBeGreaterThan(12000);
    expect(d).toBeLessThan(12800);
  });

  test("antipodal coordinates clamp cleanly without NaN", () => {
    const d = haversineM({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(Number.isFinite(d)).toBe(true);
    expect(d).toBeGreaterThan(20_000_000);
  });
});

describe("scenario fixtures through evaluate", () => {
  test("1 happy path -> Verified, no badges", () => {
    const r = ev("H01", scenario1Events(T0));
    expect(r.state).toBe("Verified");
    expect(r.declared_m3).toBe(4.5);
    expect(r.received_m3).toBe(4.4);
    expect(r.badges).toEqual([]);
  });

  test("2 dead phone -> Verified + driver_offline", () => {
    const r = ev("H01", scenario2Events(T0));
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("driver_offline");
    expect(r.badges).not.toContain("self_attested");
  });

  test("3 null volume + plant ACK -> Pendiente forever, Desconocido", () => {
    const e = scenario3Events(T0);
    const r = ev("H03", e);
    expect(r.state).toBe("Pendiente de PTAR");
    expect(r.unknown_volume).toBe(true);
    expect(r.declared_m3).toBeNull();
    expect(r.received_m3).toBe(3.1);

    const later = evaluate(job("H03"), e, NOW + 30 * 24 * 60 * 60 * 1000, CFG);
    expect(later.state).toBe("Pendiente de PTAR");
  });

  test("4 far GPS -> Disputed, outranking picked_up", () => {
    const e = scenario4Events(T0);
    const r = ev("H04", e);
    expect(r.state).toBe("Disputed");

    const later = evaluate(job("H04"), e, NOW + 30 * 24 * 60 * 60 * 1000, CFG);
    expect(later.state).toBe("Disputed");
  });

  test("4b recovered dispute -> Verified + disputed_recovered", () => {
    const r = ev("H04", scenario4RecoveredEvents(T0));
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("disputed_recovered");
  });

  test("5 grid-cut replay -> Verified via the same idempotent event", () => {
    const r = ev("H05", scenario5Events(T0));
    expect(r.state).toBe("Verified");
  });

  test("6 same-operator -> Verified + self_attested, never independently verified", () => {
    const r = ev("H02", scenario6Events(T0));
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("self_attested");
  });

  test("zero events -> Requested (H06 playground)", () => {
    expect(ev("H06", []).state).toBe("Requested");
  });
});

describe("PTAR PIN gate", () => {
  const badPinAck: AppEvent = {
    idempotency_key: "x:plant_ack:badpin",
    job_id: "H04",
    event_type: "plant_ack",
    payload: { m3: 4.4, source: "ptar_pin", pin: "0000", pin_ok: false },
    client_ts: T0,
    server_ts: T0 + 90 * 1000,
  };
  test("ack with pin_ok: false is ignored — job stays Disputed by geofence", () => {
    const events = [...scenario4Events(T0), badPinAck].sort((a, b) => a.server_ts - b.server_ts);
    const r = evaluate(job("H04"), events, NOW, CFG);
    expect(r.state).toBe("Disputed");
    expect(r.received_m3).toBeNull();
    expect(r.dispute_reason).toBe("geofence");
  });
  test("a prior rejected ack never mutes a later good one", () => {
    const good: AppEvent = {
      idempotency_key: "x:plant_ack:goodpin",
      job_id: "H04",
      event_type: "plant_ack",
      payload: { m3: 3.825, source: "ptar_pin", pin: "3916", pin_ok: true },
      client_ts: T0,
      server_ts: T0 + 120 * 1000,
    };
    const events = [...scenario4Events(T0), badPinAck, good].sort((a, b) => a.server_ts - b.server_ts);
    const r = evaluate(job("H04"), events, NOW, CFG);
    expect(r.received_m3).toBe(3.825);
    expect(r.badges).toContain("disputed_recovered");
  });
});

describe("dispute reasons", () => {
  test("far dropoff reports the geofence reason", () => {
    expect(ev("H04", scenario4Events(T0)).dispute_reason).toBe("geofence");
  });
  test("volume mismatch reports the mismatch reason", () => {
    expect(ev("H04", [{
      idempotency_key: "m:1",
      job_id: "H04",
      event_type: "plant_ack",
      payload: { m3: 3.824, source: "ptar_pin", pin_ok: true },
      client_ts: T0,
      server_ts: T0 + 60 * 1000,
    }]).dispute_reason).toBe("mismatch");
  });
});

describe("15% volume boundary", () => {
  function ack(m3: number): AppEvent[] {
    return [
      {
        idempotency_key: `x:plant_ack:b`,
        job_id: "H04",
        event_type: "plant_ack",
        payload: { m3, source: "ptar_pin", pin_ok: true },
        client_ts: T0,
        server_ts: T0 + 60 * 1000,
      },
    ];
  }
  test("exactly 15% passes (declared 4.5 / received 3.825)", () => {
    expect(ev("H04", ack(3.825)).state).toBe("Verified");
  });
  test("one mL over 15% disputes (received 3.824)", () => {
    const r = ev("H04", ack(3.824));
    expect(r.state).toBe("Disputed");
  });
  test("mismatched ACK then passing ACK -> Verified + disputed_recovered", () => {
    const mismatched: AppEvent = {
      idempotency_key: "x:plant_ack:bad",
      job_id: "H04",
      event_type: "plant_ack",
      payload: { m3: 9.9, source: "ptar_pin" },
      client_ts: T0,
      server_ts: T0 + 60 * 1000,
    };
    const e = [...scenario4Events(T0), mismatched, ...ack(4.4)];
    const r = evaluate(job("H04"), e.sort((a, b) => a.server_ts - b.server_ts), NOW, CFG);
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("disputed_recovered");
  });

  test("mismatch then recovery without any GPS -> disputed_recovered comes from mismatch alone", () => {
    const mismatched: AppEvent = {
      idempotency_key: "x:plant_ack:bad",
      job_id: "H01",
      event_type: "plant_ack",
      payload: { m3: 3.824, source: "ptar_pin", pin_ok: true },
      client_ts: T0,
      server_ts: T0 + 60 * 1000,
    };
    const good: AppEvent = {
      idempotency_key: "x:plant_ack:good",
      job_id: "H01",
      event_type: "plant_ack",
      payload: { m3: 4.4, source: "ptar_pin", pin_ok: true },
      client_ts: T0,
      server_ts: T0 + 2 * 60 * 1000,
    };
    const e = [...scenario1Events(T0), mismatched, good].sort((a, b) => a.server_ts - b.server_ts);
    const r = evaluate(job("H01"), e, NOW, CFG);
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("disputed_recovered");
  });
});

describe("geofence boundary", () => {
  // the fence compares strictly (>), so the edge is binary: on the circle is
  // inside, half a metre past is out. Same shape as the m3 3.825/3.824 pair.
  const dropoffDistM = haversineM(DISPUTE_DROPOFF, PTAR_COORD);
  const cfgWithRadius = (radiusM: number): FsmConfig => ({
    ...CFG,
    ptarCoord: PTAR_COORD,
    geofenceRadiusM: radiusM,
  });
  test("configured fence is exactly 500 m", () => {
    expect(GEOFENCE_RADIUS_M).toBe(500);
  });
  test("dropoff exactly on the fence is inside (no Disputed)", () => {
    const r = evaluate(job("H04"), scenario4Events(T0), NOW, cfgWithRadius(dropoffDistM));
    expect(r.state).toBe("Pendiente de PTAR");
    expect(r.dispute_reason).toBeUndefined();
  });
  test("half a metre outside the fence disputes", () => {
    const r = evaluate(job("H04"), scenario4Events(T0), NOW, cfgWithRadius(dropoffDistM - 0.5));
    expect(r.state).toBe("Disputed");
    expect(r.dispute_reason).toBe("geofence");
  });
});

describe("device GPS never disputes", () => {
  test("Waterloo device_gps is display-only telemetry", () => {
    const e: AppEvent = {
      idempotency_key: "x:picked_up:dev",
      job_id: "H01",
      event_type: "dropoff_gps",
      payload: { lat: 10.3021, lng: -85.8403, device_gps: DEVICE_GPS_WATERLOO },
      client_ts: T0,
      server_ts: T0,
    };
    const r = ev("H01", [e]);
    expect(r.state).not.toBe("Disputed");
  });
});

describe("staleness (render-time only)", () => {
  const events = scenario1Events(T0).filter((e) => e.event_type === "picked_up");
  const H = 60 * 60 * 1000;
  test("picking 13h ago with no arrivals fires the >12h warning", () => {
    const r = ev("H01", events);
    const picked = lastPickedTs(events);
    expect(staleWarning(r.state, picked, countArrivals(events), T0 + 13 * H)).toBe(true);
  });
  test("11h control does not fire", () => {
    const r = ev("H01", events);
    const picked = lastPickedTs(events);
    expect(staleWarning(r.state, picked, countArrivals(events), T0 + 11 * H)).toBe(false);
  });
  test("state stays Pendiente both times", () => {
    expect(ev("H01", events).state).toBe("Pendiente de PTAR");
  });
  test("an arrival ping cancels the warning", () => {
    const arrival: AppEvent = {
      idempotency_key: "x:arrival_ping:a",
      job_id: "H01",
      event_type: "arrival_ping",
      payload: {},
      client_ts: T0 + 5 * H,
      server_ts: T0 + 5 * H,
    };
    const r = ev("H01", [...events, arrival]);
    expect(staleWarning(r.state, lastPickedTs([...events, arrival]), countArrivals([...events, arrival]), T0 + 13 * H)).toBe(false);
  });
  test("threshold constant is exactly 12h", () => {
    expect(STALE_AFTER_MS).toBe(12 * H);
  });
  test("warning label copy is pinned", () => {
    expect(STALE_WARNING_LABEL_ES).toContain("No cumple");
  });
});

describe("event append idempotency", () => {
  test("same nonce replays converge to one row, same state", async () => {
    const store = makeMemStore(JOBS);
    const ins = {
      job_id: "H05",
      event_type: "plant_ack",
      payload: { m3: 5.0, pin_ok: true, source: "ptar_pin" as const },
      client_nonce: "gridrestore-1",
      client_ts: T0,
    };
    const first = await appendEvent(store, ins, NOW, CFG);
    const replay = await appendEvent(store, ins, NOW + 1000, CFG);
    expect(first.inserted).toBe(true);
    expect(replay.inserted).toBe(false);
    expect(replay.state).toEqual(first.state);
    expect(await store.listEvents("H05")).toBeArray();
    expect((await store.listEvents("H05")).length).toBe(1);
  });

  test("bad event_type -> typed error, no write", async () => {
    const store = makeMemStore(JOBS);
    await expect(
      appendEvent(store, {
        job_id: "H05",
        event_type: "requested",
        payload: {},
        client_nonce: "n",
        client_ts: T0,
      }, NOW, CFG),
    ).rejects.toBeInstanceOf(InvalidEventError);
    expect((await store.listEvents("H05")).length).toBe(0);
  });

  test("unknown job_id rejects BEFORE inserting (no orphan event, no FK crash)", async () => {
    const store = makeMemStore(JOBS);
    await expect(
      appendEvent(store, {
        job_id: "H99",
        event_type: "picked_up",
        payload: { m3: 4.5 },
        client_nonce: "ghost",
        client_ts: T0,
      }, NOW, CFG),
    ).rejects.toBeInstanceOf(InvalidEventError);
    expect((await store.listEvents("H99")).length).toBe(0);
  });

  test("out-of-range client_ts rejects before writing", async () => {
    const store = makeMemStore(JOBS);
    for (const badTs of [Number.NaN, Infinity, 1e20]) {
      await expect(
        appendEvent(store, {
          job_id: "H05",
          event_type: "picked_up",
          payload: { m3: 4.5 },
          client_nonce: `ts-${String(badTs)}`,
          client_ts: badTs,
        }, NOW, CFG),
      ).rejects.toBeInstanceOf(InvalidEventError);
    }
    expect((await store.listEvents("H05")).length).toBe(0);
  });

  test("null m3 still writes (unknown volume is a feature, not a defect)", async () => {
    const store = makeMemStore(JOBS);
    const r = await appendEvent(store, {
      job_id: "H05",
      event_type: "picked_up",
      payload: { m3: null },
      client_nonce: "n",
      client_ts: T0,
    }, NOW, CFG);
    expect(r.inserted).toBe(true);
  });

  test("zero and negative m3 never reach the log (negative declared flips the mismatch ratio)", async () => {
    const store = makeMemStore(JOBS);
    for (const m3 of [0, -5]) {
      await expect(appendEvent(store, {
        job_id: "H05",
        event_type: "plant_ack",
        payload: { m3, source: "whatsapp_sandbox" },
        client_nonce: `n${m3}`,
        client_ts: T0,
      }, NOW, CFG)).rejects.toBeInstanceOf(InvalidEventError);
    }
    expect((await store.listEvents("H05")).length).toBe(0);
  });

  test("non-finite m3 (JSON 1e999 parses to Infinity) never reaches the log", async () => {
    const store = makeMemStore(JOBS);
    await expect(appendEvent(store, {
      job_id: "H05",
      event_type: "picked_up",
      payload: { m3: Infinity, lat: 10.3021, lng: -85.843 },
      client_nonce: "inf",
      client_ts: T0,
    }, NOW, CFG)).rejects.toBeInstanceOf(InvalidEventError);
  });

  test("non-finite coords never reach the log (NaN haversine silently passes the geofence)", async () => {
    const store = makeMemStore(JOBS);
    await expect(appendEvent(store, {
      job_id: "H05",
      event_type: "dropoff_gps",
      payload: { lat: Infinity, lng: -85.8403 },
      client_nonce: "inf",
      client_ts: T0,
    }, NOW, CFG)).rejects.toBeInstanceOf(InvalidEventError);
    expect((await store.listEvents("H05")).length).toBe(0);
  });

  test("J-code mint: clone of H01 keeps only scenario 1 events and closes Verified with whatsapp_no_pin", () => {
    const { job: j, events: seedEv } = cloneScenario("H01", JOBS.map((x) => x.job_id), T0);
    expect(j.job_id).toBe("J101");
    expect(seedEv.length).toBe(scenario1Events(T0).length);
    const closedBySandbox: AppEvent[] = [
      ...seedEv,
      {
        idempotency_key: `${j.job_id}:plant_ack:wa`,
        job_id: j.job_id,
        event_type: "plant_ack",
        payload: { m3: 4.4, source: "whatsapp_sandbox", pin_ok: false },
        client_ts: T0 + 90 * 60 * 1000,
        server_ts: T0 + 90 * 60 * 1000,
      },
    ];
    const r = evaluate(j, closedBySandbox, NOW, CFG);
    expect(r.state).toBe("Verified");
    expect(r.badges).toContain("whatsapp_no_pin");

    expect(ev("H01", scenario1Events(T0)).state).toBe("Verified");
  });

  test("lastPickedTs and lastValidAckTs are order-independent and skip bad-PIN acks", () => {
    const events: AppEvent[] = [
      { idempotency_key: "1", job_id: "H01", event_type: "picked_up", payload: { m3: 4.5 }, client_ts: T0, server_ts: T0 + 5000 },
      { idempotency_key: "2", job_id: "H01", event_type: "picked_up", payload: { m3: 4.5 }, client_ts: T0, server_ts: T0 + 1000 },
      { idempotency_key: "3", job_id: "H01", event_type: "plant_ack", payload: { m3: 4.4, source: "ptar_pin", pin_ok: false }, client_ts: T0, server_ts: T0 + 9000 },
      { idempotency_key: "4", job_id: "H01", event_type: "plant_ack", payload: { m3: 4.4, source: "ptar_pin", pin_ok: true }, client_ts: T0, server_ts: T0 + 7000 },
    ];
    expect(lastPickedTs(events)).toBe(T0 + 5000);
    expect(lastValidAckTs(events)).toBe(T0 + 7000);
  });
});

describe("zero-PII shape checks", () => {
  const everything = JSON.stringify({
    JOBS,
    ENTITIES,
    scenarios: [
      scenario1Events(T0),
      scenario2Events(T0),
      scenario3Events(T0),
      scenario4Events(T0),
      scenario4RecoveredEvents(T0),
      scenario5Events(T0),
      scenario6Events(T0),
    ],
  });
  // Unanchored string-value match: must trip on any embedded phone string, not only position 0.
  const PHONE_IN_JSON = /"\+?\d[\d\s-]{6,}"/;
  test("phone-number detector actually trips on a real phone string", () => {
    expect(PHONE_IN_JSON.test('{"phone":"+506 8888-1234"}')).toBe(true);
  });
  test("no raw phone-number-like strings anywhere in jobs, entities, or scenarios", () => {
    expect(PHONE_IN_JSON.test(everything)).toBe(false);
  });
  test("no `From` field in any serialized event or job", () => {
    expect(everything).not.toContain('"From"');
    expect(everything).not.toContain('"from"');
  });
});
