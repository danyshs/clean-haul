import { afterEach, describe, expect, test } from "bun:test";
import worker from "../src/worker/index";
import { DEMO_PIN } from "../src/config/locality";
import { ENTITIES, makeCanonicalJobs } from "../src/config/sampleData";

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

interface MockRestState {
  jobs: Record<string, unknown>[];
  events: Record<string, unknown>[];
}

function makeSupabaseFetch(initial?: Partial<MockRestState>): { fetchFn: typeof fetch; state: MockRestState } {
  const t0 = Date.parse("2026-11-28T12:00:00Z");
  const state: MockRestState = {
    jobs: initial?.jobs ?? makeCanonicalJobs(t0).map((j) => ({ ...j, created_at: new Date(j.created_at).toISOString() })),
    events: initial?.events ?? [],
  };

  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/rest\/v1/, "");

    if (path === "/entities" && method === "GET") {
      return Response.json(ENTITIES);
    }
    if (path === "/jobs" && method === "GET") {
      const eq = url.searchParams.get("job_id");
      const rows = eq?.startsWith("eq.")
        ? state.jobs.filter((j) => j.job_id === eq.slice(3))
        : state.jobs;
      return Response.json(rows);
    }
    if (path === "/jobs" && method === "POST") {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> | Record<string, unknown>[];
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const row of list) {
        if (!state.jobs.some((j) => j.job_id === row.job_id)) state.jobs.push(row);
      }
      return new Response(null, { status: 201 });
    }
    if (path === "/jobs" && method === "DELETE") {
      state.jobs = [];
      return new Response(null, { status: 204 });
    }
    if (path === "/events" && method === "GET") {
      const eq = url.searchParams.get("job_id");
      const rows = eq?.startsWith("eq.")
        ? state.events.filter((e) => e.job_id === eq.slice(3))
        : state.events;
      return Response.json(rows);
    }
    if (path === "/events" && method === "POST") {
      const parsed = JSON.parse(String(init?.body ?? "[]")) as Record<string, unknown>[];
      for (const row of parsed) {
        if (state.events.some((e) => e.idempotency_key === row.idempotency_key)) {
          return Response.json({ code: "23505" }, { status: 409 });
        }
        state.events.push(row);
      }
      return new Response(null, { status: 201 });
    }
    if (path === "/events" && method === "DELETE") {
      state.events = [];
      return new Response(null, { status: 204 });
    }
    if (path === "/entities" && method === "POST") {
      return new Response(null, { status: 201 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;

  return { fetchFn, state };
}

async function twilioSig(token: string, fullUrl: string, params: Record<string, string>): Promise<string> {
  const pairs = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}${v}`)
    .join("");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(fullUrl + pairs)));
  return btoa(sig.reduce((acc, b) => acc + String.fromCharCode(b), ""));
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

  test("POST /api/debug reset: backend failure -> flat 500 JSON, no leak", async () => {
    globalThis.fetch = leakyFetch();
    const res = await worker.request("/api/debug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    }, env());
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("no se pudo restaurar");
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

describe("worker API contract and guards", () => {
  test("missing Supabase env returns 503 consistently across endpoints", async () => {
    const r1 = await worker.request("/api/jobs", {}, {});
    expect(r1.status).toBe(503);
    const r2 = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H01",
        event_type: "picked_up",
        payload: { m3: 4.5 },
        client_nonce: "x",
        client_ts: 0,
      }),
    }, {});
    expect(r2.status).toBe(503);
  });

  test("unknown /api/* path returns 404 JSON instead of SPA fallback HTML", async () => {
    const res = await worker.request("/api/nonexistent", {}, env());
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("ruta no encontrada");
  });

  test("GET /api/jobs returns board and ?job_id returns 404 for unknown job", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    const all = await worker.request("/api/jobs", {}, env());
    expect(all.status).toBe(200);
    const body = (await all.json()) as { jobs: { job_id: string }[] };
    expect(body.jobs.length).toBe(6);

    const missing = await worker.request("/api/jobs?job_id=H99", {}, env());
    expect(missing.status).toBe(404);
  });

  test("POST /api/jobs validates entities and allocates H07", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    const badProp = await worker.request("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_id: "ent_unknown",
        hauler_id: "ent_cisternas",
        ptar_id: "ent_chorotega",
        declared_m3: 4.0,
      }),
    }, env());
    expect(badProp.status).toBe(400);

    const created = await worker.request("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_id: "ent_brisa",
        hauler_id: "ent_cisternas",
        ptar_id: "ent_chorotega",
        declared_m3: 4.0,
      }),
    }, env());
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ job_id: "H07" });
  });

  test("POST /api/events rejects non-object payload, bad client_ts, and unauthenticated plant_ack", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    for (const payload of [[], "str", 42]) {
      const res = await worker.request("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: "H01",
          event_type: "picked_up",
          payload,
          client_nonce: "n1",
          client_ts: 0,
        }),
      }, env());
      expect(res.status).toBe(400);
    }

    const hugeTs = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H01",
        event_type: "picked_up",
        payload: { m3: 4.5 },
        client_nonce: "n-ts",
        client_ts: 1e20,
      }),
    }, env());
    expect(hugeTs.status).toBe(400);

    // Omitting source or spoofing whatsapp_sandbox on /api/events must not bypass the gate PIN.
    for (const badAck of [{ m3: 4.5 }, { m3: 4.5, source: "whatsapp_sandbox" }, { m3: 4.5, source: "ptar_pin", pin: "0000" }]) {
      const res = await worker.request("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: "H01",
          event_type: "plant_ack",
          payload: badAck,
          client_nonce: "n-ack",
          client_ts: 0,
        }),
      }, env());
      expect(res.status).toBe(403);
    }
    expect(mock.state.events.length).toBe(0);
  });

  test("POST /api/events valid plant_ack verifies job and strips raw PIN before persistence", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    const res = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H01",
        event_type: "plant_ack",
        payload: { m3: 4.4, source: "ptar_pin", pin: DEMO_PIN },
        client_nonce: "ack-ok",
        client_ts: Date.parse("2026-11-28T13:00:00Z"),
      }),
    }, env());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { inserted: boolean; state: string };
    expect(body.inserted).toBe(true);
    expect(body.state).toBe("Verified");
    expect(mock.state.events.length).toBe(1);
    const storedPayload = mock.state.events[0]!.payload as Record<string, unknown>;
    expect(storedPayload.pin_ok).toBe(true);
    expect(storedPayload.pin).toBeUndefined();
  });

  test("POST /api/events on unknown job_id returns 400 (never 500)", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    const res = await worker.request("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: "H99",
        event_type: "picked_up",
        payload: { m3: 4.5 },
        client_nonce: "ghost",
        client_ts: Date.parse("2026-11-28T13:00:00Z"),
      }),
    }, env());
    expect(res.status).toBe(400);
    expect(mock.state.events.length).toBe(0);
  });

  test("POST /api/whatsapp/webhook checks config, verifies HMAC-SHA1 signature, and returns TwiML", async () => {
    const mock = makeSupabaseFetch();
    globalThis.fetch = mock.fetchFn;

    const noToken = await worker.request("/api/whatsapp/webhook", { method: "POST" }, env());
    expect(noToken.status).toBe(503);

    const noUrl = await worker.request("/api/whatsapp/webhook", { method: "POST" }, {
      ...env(),
      TWILIO_AUTH_TOKEN: "secret",
    });
    expect(noUrl.status).toBe(503);

    const webhookEnv = {
      ...env(),
      TWILIO_AUTH_TOKEN: "secret-token",
      APP_PUBLIC_URL: "https://cleanhaul.tech",
    };

    const badSig = await worker.request("/api/whatsapp/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": "wrong" },
      body: new URLSearchParams({ Body: "PEDIR" }).toString(),
    }, webhookEnv);
    expect(badSig.status).toBe(403);

    const params = {
      AccountSid: "AC123",
      Body: "PEDIR",
      From: "whatsapp:+50688881234",
      To: "whatsapp:+17372508034",
    };
    const sig = await twilioSig(webhookEnv.TWILIO_AUTH_TOKEN, "https://cleanhaul.tech/api/whatsapp/webhook", params);
    const ok = await worker.request("/api/whatsapp/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": sig },
      body: new URLSearchParams(params).toString(),
    }, webhookEnv);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("application/xml");
    const xml = await ok.text();
    expect(xml).toContain("Trabajo J101 creado");
    // Sender phone number must never be persisted.
    expect(JSON.stringify(mock.state)).not.toContain("88881234");
  });
});
