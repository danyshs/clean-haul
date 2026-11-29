
import type { AppEvent, JobRow } from "./fsm";
import type { StoredEvent } from "./events";
import type { Entity } from "../config/sampleData";
import type { RequisitionStore } from "./commands";

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`${name} is not set`);
    this.name = "MissingEnvError";
  }
}

export interface SupabaseEnv {
  url: string;
  serviceKey: string;
}

export type EnvRecord = Record<string, string | undefined>;

export function readSupabaseEnv(env: EnvRecord): SupabaseEnv {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new MissingEnvError("SUPABASE_URL / SUPABASE_SERVICE_KEY");
  }
  return { url: url.replace(/\/$/, ""), serviceKey: key };
}

interface RestEnv {
  baseUrl: string;
  serviceKey: string;
}

function authHeaders(env: RestEnv): HeadersInit {
  return {
    apikey: env.serviceKey,
    Authorization: `Bearer ${env.serviceKey}`,
    "Content-Type": "application/json",
  };
}

function authedUrl(env: RestEnv, path: string): string {
  const joiner = path.includes("?") ? "&" : "?";
  return `${env.baseUrl}${path}${joiner}apikey=${encodeURIComponent(env.serviceKey)}`;
}

const isoMs = (ms: number): string => new Date(ms).toISOString();
const msIso = (iso: string): number => Date.parse(iso);

function eventToDb(e: AppEvent): Record<string, unknown> {
  return { ...e, client_ts: isoMs(e.client_ts), server_ts: isoMs(e.server_ts) };
}
function eventFromDb(e: Record<string, unknown>): AppEvent {
  return { ...e, client_ts: msIso(e.client_ts as string), server_ts: msIso(e.server_ts as string) } as AppEvent;
}
function jobToDb(j: JobRow): Record<string, unknown> {
  return { ...j, created_at: isoMs(j.created_at) };
}
function jobFromDb(j: Record<string, unknown>): JobRow {
  return { ...j, created_at: msIso(j.created_at as string) } as JobRow;
}

export function makeRestEventStore(
  env: RestEnv,
): RequisitionStore & {
  getEntities(): Promise<Entity[]>;
  insertJob(job: JobRow): Promise<void>;
  listAllEvents(): Promise<AppEvent[]>;
  resetCanonical(entities: Entity[], jobs: JobRow[], events: AppEvent[]): Promise<void>;
} {
  async function req(path: string, init?: RequestInit): Promise<unknown> {
    const res = await fetch(authedUrl(env, path), init);
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`supabase ${res.status} on ${path}: ${body.slice(0, 300)}`);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  return {
    async insertIgnore(key, row: StoredEvent): Promise<boolean> {
      const body = JSON.stringify([{ ...eventToDb(row), idempotency_key: key }]);
      const res = await fetch(authedUrl(env, "/events"), {
        method: "POST",
        headers: authHeaders(env),
        body,
      });
      if (res.ok) return res.status === 201;

      const errBody = (await res.json().catch(() => ({}))) as { code?: string };
      if (errBody.code === "23505") return false;
      throw new Error(`supabase ${res.status} on events insert: ${JSON.stringify(errBody).slice(0, 300)}`);
    },
    async listEvents(jobId: string): Promise<AppEvent[]> {
      const data = await req(`/events?job_id=eq.${encodeURIComponent(jobId)}&order=server_ts.asc`);
      return (data as Record<string, unknown>[]).map(eventFromDb);
    },
    async getJob(jobId: string): Promise<JobRow | null> {
      const data = await req(`/jobs?job_id=eq.${encodeURIComponent(jobId)}&limit=1`);
      const rows = data as Record<string, unknown>[];
      const first = rows[0];
      return first !== undefined ? jobFromDb(first) : null;
    },
    async getJobs(): Promise<JobRow[]> {
      return ((await req("/jobs?order=job_id.asc")) as Record<string, unknown>[]).map(jobFromDb);
    },
    async getEntities(): Promise<Entity[]> {
      return (await req("/entities?order=id.asc")) as Entity[];
    },

    async insertJob(job: JobRow): Promise<void> {
      const r = await fetch(authedUrl(env, "/jobs"), {
        method: "POST",
        headers: { ...authHeaders(env), Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify(jobToDb(job)),
      });
      if (!r.ok) throw new Error(`supabase ${r.status} on jobs insert`);
    },
    async listAllEvents(): Promise<AppEvent[]> {
      return ((await req("/events?order=server_ts.asc")) as Record<string, unknown>[]).map(eventFromDb);
    },

    async resetCanonical(entities: Entity[], jobs: JobRow[], events: AppEvent[]): Promise<void> {
      for (const pattern of ["H*", "J*"]) {
        const delEvents = await fetch(
          authedUrl(env, `/events?job_id=like.${pattern}`),
          { method: "DELETE", headers: authHeaders(env) },
        );
        if (!delEvents.ok) throw new Error(`supabase ${delEvents.status} on events delete ${pattern}`);
        const delJobs = await fetch(
          authedUrl(env, `/jobs?job_id=like.${pattern}`),
          { method: "DELETE", headers: authHeaders(env) },
        );
        if (!delJobs.ok) throw new Error(`supabase ${delJobs.status} on jobs delete ${pattern}`);
      }
      const post = async (table: string, rows: unknown): Promise<Response> =>
        fetch(authedUrl(env, `/${table}`), {
          method: "POST",
          headers: { ...authHeaders(env), Prefer: "resolution=ignore-duplicates,return=minimal" },
          body: JSON.stringify(rows),
        });
      const e1 = await post("entities", entities);
      if (!e1.ok) throw new Error(`supabase ${e1.status} on entities upsert: ${(await e1.text()).slice(0, 300)}`);
      const e2 = await post("jobs", jobs.map(jobToDb));
      if (!e2.ok) throw new Error(`supabase ${e2.status} on jobs upsert: ${(await e2.text()).slice(0, 300)}`);
      const e3 = await post("events", events.map(eventToDb));
      if (!e3.ok) throw new Error(`supabase ${e3.status} on events upsert: ${(await e3.text()).slice(0, 300)}`);
    },
  };
}
