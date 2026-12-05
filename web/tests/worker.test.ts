import { afterEach, describe, expect, test } from "bun:test";
import worker from "../src/worker/index";

// Canary: if any 500 path echoes String(e), this string reaches the client.
const LEAK = "INTERNAL-LEAK-MARKER-XYZ";
const realFetch = globalThis.fetch;

function leakyFetch(): typeof fetch {
  // an async throwing fn is a fetch for our purposes; bun's global fetch type
  // also carries preconnect, which we never use in this stub
  return (async () => {
    throw new Error(`supabase 503 on /events: ${LEAK}`);
  }) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

function env(): Record<string, string> {
  return { SUPABASE_URL: "https://sup.example.test", SUPABASE_SERVICE_KEY: "k" };
}

describe("worker 500s never carry backend internals", () => {
  test("GET /api/jobs: backend failure -> flat 500, no leak", async () => {
    globalThis.fetch = leakyFetch();
    const res = await worker.request("/api/jobs", {}, env());
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("error interno del servidor");
    expect(text).not.toContain(LEAK);
    expect(text).not.toContain("sup.example.test");
  });

  test("POST /api/events: backend failure -> flat 500, no leak", async () => {
    globalThis.fetch = leakyFetch();
    const res = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H01",
        event_type: "picked_up",
        payload: { m3: 4.5 },
        client_nonce: "x",
        client_ts: 0,
      }),
    }, env());
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("error interno del servidor");
    expect(text).not.toContain(LEAK);
  });

  test("POST /api/debug mint_scenario: backend failure -> flat message, no leak", async () => {
    globalThis.fetch = leakyFetch();
    const res = await worker.request("/api/debug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mint_scenario", scenario: 1 }),
    }, env());
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("no se pudo acuñar");
    expect(text).not.toContain(LEAK);
  });

  test("typed 400s stay visible — validation copy is user-facing", async () => {
    const res = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H1",
        event_type: "picked_up",
        payload: {},
        client_nonce: "x",
        client_ts: 0,
      }),
    }, env());
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("job_id no válido");
  });

  test("success paths intact: whatsapp_sim answers help without touching the backend", async () => {
    const res = await worker.request("/api/debug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "whatsapp_sim", body: "HOLA" }),
    }, env());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; reply: string };
    expect(body.ok).toBe(true);
    expect(body.reply).toContain("SOLICITAR");
  });
});
