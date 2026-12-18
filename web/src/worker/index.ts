
import { Hono, type Context } from "hono";
import { makeRestEventStore, readSupabaseEnv, type EnvRecord } from "../lib/db";
import { buildBoard } from "../lib/board";
import { appendEvent, InvalidEventError, type EventInsert } from "../lib/events";
import { executeCommand } from "../lib/commands";
import { defaultFsmConfig } from "../config/sampleData";
import { DEMO_PIN } from "../config/locality";
import {
  ENTITIES,
  SCENARIO_EVENTS,
  cloneScenario,
  makeCanonicalJobs,
} from "../config/sampleData";
import type { AppEvent, JobRow } from "../lib/fsm";

export interface WorkerEnv extends EnvRecord {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_TEMPLATE_SID?: string;
  APP_PUBLIC_URL?: string;
}

const app = new Hono<{ Bindings: WorkerEnv }>();

function err(c: { json: (body: unknown, status: number) => Response }, msg: string, status: number): Response {
  return c.json({ error: msg }, status);
}

// 500s must not carry internals: String(e) can embed supabase paths and
// slices of upstream response bodies, and this API is public. The detail
// stays in the worker log (wrangler tail), the client gets a flat line.
function errInternal(c: { json: (body: unknown, status: number) => Response }, e: unknown, msg: string): Response {
  console.error("worker error:", e);
  return err(c, msg, 500);
}

const SEED_JOB: Record<number, string> = {
  1: "H01",
  2: "H01",
  3: "H03",
  4: "H04",
  5: "H05",
  6: "H02",
};

function canonicalEvents(t0: number): AppEvent[] {
  return [
    ...SCENARIO_EVENTS[1]!(t0),
    ...SCENARIO_EVENTS[6]!(t0),
    ...SCENARIO_EVENTS[3]!(t0),
    ...SCENARIO_EVENTS[4]!(t0),
    ...SCENARIO_EVENTS[5]!(t0),
  ];
}

function remintEvents(jobId: string, scenario: number, t0: number): AppEvent[] {
  const source = SCENARIO_EVENTS[scenario]?.(t0);
  if (source === undefined) return [];
  return source.map((e, i) => ({
    ...e,
    job_id: jobId,
    idempotency_key: `${jobId}:${e.event_type}:demo${scenario}x${i}`,
  }));
}

app.get("/api/jobs", async (c) => {
  let env: ReturnType<typeof readSupabaseEnv>;
  try {
    env = readSupabaseEnv(c.env);
  } catch {
    return err(c, "base de datos no configurada", 503);
  }
  const cfg = defaultFsmConfig();
  const jobId = c.req.query("job_id");
  try {
    const store = makeRestEventStore({ baseUrl: `${env.url}/rest/v1`, serviceKey: env.serviceKey });
    const [jobs, events, entities] = await Promise.all([
      store.getJobs(),
      store.listAllEvents(),
      store.getEntities(),
    ]);
    const now = Date.now();
    if (jobId === undefined) {
      return c.json({ jobs: buildBoard(jobs, events, entities, now, cfg) });
    }
    const job = jobs.find((j) => j.job_id === jobId) ?? null;
    if (job === null) return err(c, "trabajo no encontrado", 404);
    const board = buildBoard([job], events, entities, now, cfg);
    const view = board.find((b) => b.job_id === jobId) ?? null;

    const jobEvents = events
      .filter((e) => e.job_id === jobId)
      .map((e) => ({
        event_type: e.event_type,
        payload: e.payload,
        client_ts: e.client_ts,
        server_ts: e.server_ts,
      }));
    return c.json({ job: view, events: jobEvents });
  } catch (e) {
    return errInternal(c, e, "error interno del servidor");
  }
});

app.post("/api/jobs", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return err(c, "cuerpo no válido", 400);
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const declared = b.declared_m3;
  const valid =
    typeof b.property_id === "string" &&
    typeof b.hauler_id === "string" &&
    typeof b.ptar_id === "string" &&
    (declared === undefined || declared === null ||
      (typeof declared === "number" && Number.isFinite(declared) && declared > 0));
  if (!valid) return err(c, "datos del formulario no válidos", 400);

  let env: ReturnType<typeof readSupabaseEnv>;
  try {
    env = readSupabaseEnv(c.env);
  } catch {
    return err(c, "base de datos no configurada", 503);
  }
  try {
    const store = makeRestEventStore({ baseUrl: `${env.url}/rest/v1`, serviceKey: env.serviceKey });
    const entities = await store.getEntities();
    const byId = new Map(entities.map((e) => [e.id, e]));
    const prop = byId.get(String(b.property_id));
    const hauler = byId.get(String(b.hauler_id));
    const ptar = byId.get(String(b.ptar_id));
    if (prop === undefined || prop.kind !== "property") return err(c, "propiedad desconocida", 400);
    if (hauler === undefined || hauler.kind !== "hauler") return err(c, "transportista desconocido", 400);
    if (ptar === undefined || ptar.kind !== "ptar") return err(c, "PTAR desconocida", 400);
    if (hauler.plate === null) return err(c, "transportista sin placa", 400);

    const existing = await store.getJobs();
    let n = 7;
    while (existing.some((j: JobRow) => j.job_id === `H${String(n).padStart(2, "0")}`)) n += 1;
    if (n > 99) return err(c, "espacio de códigos agotado", 409);
    const jobId = `H${String(n).padStart(2, "0")}`;

    await store.insertJob({
      job_id: jobId,
      property_id: prop.id,
      hauler_id: hauler.id,
      ptar_id: ptar.id,
      declared_m3: typeof declared === "number" ? declared : null,
      plate: hauler.plate,
      created_at: Date.now(),
    });
    return c.json({ job_id: jobId }, 201);
  } catch (e) {
    return errInternal(c, e, "error interno del servidor");
  }
});

app.post("/api/events", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return err(c, "cuerpo no válido", 400);
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const shapeOk =
    typeof b.job_id === "string" &&
    typeof b.event_type === "string" &&
    typeof b.client_nonce === "string" &&
    typeof b.client_ts === "number" &&
    Number.isFinite(b.client_ts) &&
    Math.abs(b.client_ts) <= 8.64e15 &&
    typeof b.payload === "object" &&
    b.payload !== null &&
    !Array.isArray(b.payload);
  if (!shapeOk) return err(c, "campos de evento no válidos", 400);

  let env: ReturnType<typeof readSupabaseEnv>;
  try {
    env = readSupabaseEnv(c.env);
  } catch {
    return err(c, "base de datos no configurada", 503);
  }

  try {
    const store = makeRestEventStore({ baseUrl: `${env.url}/rest/v1`, serviceKey: env.serviceKey });
    const rawPayload = b.payload as EventInsert["payload"];
    const insert: EventInsert = {
      job_id: b.job_id as string,
      event_type: b.event_type as string,
      payload: rawPayload,
      client_nonce: b.client_nonce as string,
      client_ts: b.client_ts as number,
    };

    // Public API closures always go through the gate PIN check; WhatsApp closes
    // enter via the signed webhook -> commands.ts directly, never this endpoint.
    if (insert.event_type === "plant_ack") {
      if (rawPayload.source !== "ptar_pin" || rawPayload.pin !== DEMO_PIN) {
        return err(c, "PIN incorrecto", 403);
      }
      const { pin: _pin, ...rest } = rawPayload;
      insert.payload = { ...rest, pin_ok: true };
    } else if (rawPayload.pin !== undefined) {
      const { pin: _pin, ...rest } = rawPayload;
      insert.payload = rest;
    }
    const { inserted, state } = await appendEvent(store, insert, Date.now(), defaultFsmConfig());
    return c.json({ inserted, state: state.state, badges: state.badges });
  } catch (e) {
    if (e instanceof InvalidEventError) {
      return err(c, e.message, 400);
    }
    return errInternal(c, e, "error interno del servidor");
  }
});

function twiml(c: { body: (text: string, status: number, headers?: Record<string, string>) => Response }, text: string): Response {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${text.replace(/[<>&]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[ch] ?? ch)}</Message></Response>`;

  return c.body(xml, 200, {
    "Content-Type": "application/xml",
    "Cache-Control": "no-transform",
  });
}

function webhookUrl(env: WorkerEnv): string {
  const base = env.APP_PUBLIC_URL;
  if (!base) throw new Error("APP_PUBLIC_URL no está configurada");
  return `${base.replace(/\/$/, "")}/api/whatsapp/webhook`;
}

async function hmacSha1Base64(token: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return btoa(sig.reduce((acc, b) => acc + String.fromCharCode(b), ""));
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validSignature(params: URLSearchParams, header: string | undefined, token: string, env: WorkerEnv): Promise<boolean> {
  if (header === undefined) return false;

  // Twilio signs the URL plus sorted key=value params — never the raw body.
  const pairs = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}${v}`)
    .join("");
  return timingSafeEqualStr(await hmacSha1Base64(token, webhookUrl(env) + pairs), header);
}

async function sendTemplateAck(
  c: Context,
  accountSid: string,
  texterPhone: string,
  sandboxPhone: string,
  jobId: string,
): Promise<void> {
  const token = c.env.TWILIO_AUTH_TOKEN;
  const contentSid = c.env.TWILIO_TEMPLATE_SID;
  if (!token || !contentSid) return;
  const vars = JSON.stringify({ 1: "Clean Haul", 2: jobId });
  const auth = btoa(`${accountSid}:${token}`);
  await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      From: sandboxPhone,
      To: texterPhone,
      ContentSid: contentSid,
      ContentVariables: vars,
    }).toString(),
  });
}

app.post("/api/whatsapp/webhook", async (c) => {
  const token = c.env.TWILIO_AUTH_TOKEN;
  if (!token) {
    return err(c, "webhook sin token — no firmable", 503);
  }
  if (!c.env.APP_PUBLIC_URL) {
    return err(c, "webhook sin URL pública — no firmable", 503);
  }
  const rawBody = await c.req.text();
  const params = new URLSearchParams(rawBody);
  if (!(await validSignature(params, c.req.header("X-Twilio-Signature"), token, c.env))) {
    return err(c, "firma inválida", 403);
  }

  const body = params.get("Body") ?? "";

  const accountSid = params.get("AccountSid") ?? "";
  const fromPhone = params.get("From") ?? "";
  const toPhone = params.get("To") ?? "";

  try {
    const env = readSupabaseEnv(c.env);
    const store = makeRestEventStore({ baseUrl: `${env.url}/rest/v1`, serviceKey: env.serviceKey });
    const outcome = await executeCommand(body, store, Date.now());
    if (
      outcome.job_id !== null &&
      c.env.TWILIO_TEMPLATE_SID &&
      accountSid !== "" &&
      fromPhone !== "" &&
      toPhone !== ""
    ) {
      const ack = sendTemplateAck(c, accountSid, fromPhone, toPhone, outcome.job_id).catch(() => {});
      try {
        c.executionCtx.waitUntil(ack);
      } catch {
        // Test requests run without a Cloudflare ExecutionContext.
      }
    }
    return twiml(c, outcome.reply);
  } catch {

    return twiml(c, "No se pudo procesar el mensaje. Intenta de nuevo.");
  }
});

app.post("/api/debug", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return err(c, "cuerpo no válido", 400);
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const action = typeof b.action === "string" ? b.action : "";

  let env: ReturnType<typeof readSupabaseEnv>;
  try {
    env = readSupabaseEnv(c.env);
  } catch {
    return err(c, "base de datos no configurada", 503);
  }
  const store = makeRestEventStore({ baseUrl: `${env.url}/rest/v1`, serviceKey: env.serviceKey });

  const now = Date.now();

  if (action === "reset") {
    try {
      await store.resetCanonical(ENTITIES, makeCanonicalJobs(now), canonicalEvents(now));
      return c.json({ ok: true, reset: true });
    } catch (e) {
      return errInternal(c, e, "no se pudo restaurar");
    }
  }

  if (action === "mint_scenario") {
    const scenario = typeof b.scenario === "number" ? b.scenario : 0;
    const seedId = SEED_JOB[scenario];
    if (seedId === undefined) return err(c, "escenario desconocido", 400);
    try {
      const taken = (await store.getJobs()).map((j: JobRow) => j.job_id);
      const { job } = cloneScenario(seedId, taken, now);
      await store.insertJob(job);
      for (const e of remintEvents(job.job_id, scenario, now)) {
        await store.insertIgnore(e.idempotency_key, e);
      }
      return c.json({ ok: true, job_id: job.job_id, scenario });
    } catch (e) {
      return errInternal(c, e, "no se pudo acuñar");
    }
  }

  if (action === "stale_inject") {

    try {
      const taken = (await store.getJobs()).map((j: JobRow) => j.job_id);
      const { job } = cloneScenario("H01", taken, now);
      await store.insertJob(job);
      const tPick = now - 13 * 60 * 60 * 1000;
      await store.insertIgnore(`${job.job_id}:picked_up:stale${now}`, {
        idempotency_key: `${job.job_id}:picked_up:stale${now}`,
        job_id: job.job_id,
        event_type: "picked_up",
        payload: { m3: 4.5, lat: 10.3021, lng: -85.843 },
        client_ts: tPick,
        server_ts: tPick,
      });
      return c.json({ ok: true, job_id: job.job_id });
    } catch (e) {
      return errInternal(c, e, "no se pudo acuñar");
    }
  }

  if (action === "whatsapp_sim") {

    if (typeof b.body !== "string") return err(c, "se requiere 'body'", 400);
    try {
      const outcome = await executeCommand(b.body, store, now);
      return c.json({ ok: true, reply: outcome.reply });
    } catch (e) {
      return errInternal(c, e, "simulador falló");
    }
  }

  return err(c, "acción desconocida", 400);
});

app.all("/api/*", (c) => err(c, "ruta no encontrada", 404));

app.all("*", (c) => {
  const assets = (c.env as { ASSETS?: { fetch: (r: Request) => Promise<Response> } }).ASSETS;
  if (assets === undefined) return err(c, "assets binding missing", 500);
  return assets.fetch(c.req.raw);
});

export default app;
