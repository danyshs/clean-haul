import { describe, expect, test } from "bun:test";
import { executeCommand, type RequisitionStore } from "../src/lib/commands";
import { buildBoard } from "../src/lib/board";
import { bitacoraCsv, bitacoraJson, bitacoraRows, COLUMNS } from "../src/lib/bitacora";
import {
  defaultFsmConfig,
  ENTITIES,
  makeCanonicalJobs,
  scenario1Events,
  scenario4Events,
  scenario6Events,
} from "../src/config/sampleData";
import type { AppEvent, JobRow } from "../src/lib/fsm";
import type { StoredEvent } from "../src/lib/events";

const T0 = Date.parse("2026-11-28T12:00:00Z");
const NOW = T0 + 2 * 60 * 60 * 1000;
const CFG = defaultFsmConfig();

function makeReqStore(initialJobs: JobRow[], initialEvents: AppEvent[] = []): RequisitionStore {
  const jobs = new Map<string, JobRow>(initialJobs.map((j) => [j.job_id, j]));
  const events = new Map<string, StoredEvent>(initialEvents.map((e) => [e.idempotency_key, e]));
  return {
    async insertIgnore(key, row): Promise<boolean> {
      if (events.has(key)) return false;
      events.set(key, row);
      return true;
    },
    async listEvents(jobId: string): Promise<AppEvent[]> {
      return [...events.values()]
        .filter((e) => e.job_id === jobId)
        .sort((a, b) => a.server_ts - b.server_ts);
    },
    async getJob(jobId: string): Promise<JobRow | null> {
      return jobs.get(jobId) ?? null;
    },
    async getJobs(): Promise<JobRow[]> {
      return [...jobs.values()];
    },
    async insertJob(job: JobRow): Promise<void> {
      jobs.set(job.job_id, job);
    },
  };
}

describe("executeCommand", () => {
  test("PEDIR clones default H01 and OK closes the minted J101 as Verified + whatsapp_no_pin", async () => {
    const store = makeReqStore(makeCanonicalJobs(T0));
    const created = await executeCommand("PEDIR", store, NOW, CFG);
    expect(created.wrote).toBe(true);
    expect(created.job_id).toBe("J101");
    expect(created.reply).toContain("OK 4.5 J101");

    const closed = await executeCommand("OK 4,4 J101", store, NOW + 60_000, CFG);
    expect(closed.wrote).toBe(true);
    expect(closed.job_id).toBe("J101");

    const status = await executeCommand("VER J101", store, NOW + 120_000, CFG);
    expect(status.wrote).toBe(false);
    expect(status.reply).toContain("Verified");
    expect(status.reply).toContain("whatsapp_no_pin");
  });

  test("SOLICITAR <custom job> clones the named job's actual properties instead of falling back to H01", async () => {
    const custom: JobRow = {
      job_id: "H07",
      property_id: "ent_palmeras",
      hauler_id: "ent_hidricos",
      ptar_id: "ent_hidricos_ptar",
      declared_m3: 8.2,
      plate: "SAMPLE-210",
      created_at: T0,
    };
    const store = makeReqStore([...makeCanonicalJobs(T0), custom]);
    const out = await executeCommand("SOLICITAR H07", store, NOW, CFG);
    expect(out.job_id).toBe("J101");
    const cloned = await store.getJob("J101");
    expect(cloned).not.toBeNull();
    expect(cloned!.property_id).toBe("ent_palmeras");
    expect(cloned!.declared_m3).toBe(8.2);
    expect(cloned!.plate).toBe("SAMPLE-210");
  });

  test("help, parse errors, and unknown jobs never write to the store", async () => {
    const store = makeReqStore(makeCanonicalJobs(T0));
    for (const raw of ["HOLA", "OK 4.5", "OK 4.5 H99", "VER H99", "PEDIR H99"]) {
      const out = await executeCommand(raw, store, NOW, CFG);
      expect(out.wrote).toBe(false);
    }
    expect((await store.getJobs()).length).toBe(6);
  });
});

describe("buildBoard and bitácora export", () => {
  test("buildBoard sorts H before J and sets received_at only for valid plant_acks", () => {
    const jobs: JobRow[] = [
      { ...makeCanonicalJobs(T0)[0]!, job_id: "J101" },
      makeCanonicalJobs(T0)[0]!,
      makeCanonicalJobs(T0)[3]!, // H04 (geofence disputed, no plant_ack)
      makeCanonicalJobs(T0)[1]!, // H02 (same operator)
    ];
    const events: AppEvent[] = [
      ...scenario1Events(T0),
      ...scenario4Events(T0),
      ...scenario6Events(T0),
    ];
    const board = buildBoard(jobs, events, ENTITIES, NOW, CFG);
    expect(board.map((b) => b.job_id)).toEqual(["H01", "H02", "H04", "J101"]);

    const h01 = board.find((b) => b.job_id === "H01")!;
    const h04 = board.find((b) => b.job_id === "H04")!;
    expect(h01.received_at).toBe(T0 + 45 * 60 * 1000);
    expect(h04.state).toBe("Disputed");
    expect(h04.dispute_reason).toBe("geofence");
    expect(h04.received_at).toBeNull();
    expect(h04.last_event_at).toBe(T0 + 30 * 60 * 1000);
  });

  test("bitacoraRows leaves Fecha recepción empty when plant never acknowledged", () => {
    const board = buildBoard(
      [makeCanonicalJobs(T0)[0]!, makeCanonicalJobs(T0)[3]!],
      [...scenario1Events(T0), ...scenario4Events(T0)],
      ENTITIES,
      NOW,
      CFG,
    );
    const rows = bitacoraRows(board);
    expect(rows[0]![1]).toBe(new Date(T0 + 45 * 60 * 1000).toISOString());
    expect(rows[1]![1]).toBe("");

    const parsed = JSON.parse(bitacoraJson(board)) as { columnas: string[]; filas: unknown[][] };
    expect(parsed.columnas).toEqual([...COLUMNS]);
    expect(parsed.filas.length).toBe(2);
  });

  test("bitacoraCsv escapes commas, quotes, newlines, and spreadsheet formula prefixes", () => {
    const row = buildBoard(
      [makeCanonicalJobs(T0)[0]!],
      scenario1Events(T0),
      ENTITIES.map((e) =>
        e.id === "ent_brisa" ? { ...e, name: '=Hotel "Brisa", del\nEstero' } : e,
      ),
      NOW,
      CFG,
    );
    const csv = bitacoraCsv(row);
    expect(csv).toContain(`"'=Hotel ""Brisa"", del\nEstero"`);
  });
});
