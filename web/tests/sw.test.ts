import { afterEach, beforeEach, describe, expect, test } from "bun:test";

// Drive the real public/sw.js: stub enough of the ServiceWorkerGlobalScope,
// then fire captured fetch events at a fake Cache. Requests are plain
// objects — the handler only reads .url, .mode, and .method.
type FetchHandler = (e: { request?: { url: string; mode: string; method?: string }; respondWith?: (p: Promise<Response>) => void; waitUntil?: (p: Promise<unknown>) => void }) => void;
const handlers: Record<string, FetchHandler> = {};

const stored = new Map<string, Response>();
const fakeCache = {
  put: async (req: { url: string }, res: Response): Promise<void> => {
    stored.set(new URL(req.url, "https://app.test").pathname, res);
  },
  // add/addAll mirror the real API: fetch, then cache (install-time use).
  add: async (url: string): Promise<void> => {
    const res = await globalThis.fetch(url);
    await fakeCache.put({ url }, res);
  },
  addAll: async (urls: string[]): Promise<void> => {
    await Promise.all(urls.map((u) => fakeCache.add(u)));
  },
  keys: async (): Promise<string[]> => [...stored.keys()],
  delete: async (k: string): Promise<boolean> => stored.delete(k),
};
const fakeCaches = {
  open: async (): Promise<typeof fakeCache> => fakeCache,
  match: async (req: string | { url: string }): Promise<Response | undefined> => {
    const raw = typeof req === "string" ? req : req.url;
    const u = new URL(raw, "https://app.test");
    return stored.get(u.pathname + u.search);
  },
};

globalThis.caches = fakeCaches as unknown as typeof globalThis.caches;
globalThis.self = {
  addEventListener: (name: string, fn: FetchHandler): void => { handlers[name] = fn; },
  location: { origin: "https://app.test" },
  skipWaiting: (): void => undefined,
  clients: { claim: (): void => undefined },
} as unknown as typeof globalThis.self;

// sw.js must stay a classic script (module service workers need newer
// browsers than an old plant PC may have), so it has no exports to import.
// Indirect eval runs the real file's code in global scope, against the
// stubs above — same code the browser would execute.
const swSource = await Bun.file(new URL("../public/sw.js", import.meta.url)).text();
(0, eval)(swSource);

const realFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = (async () => new Response("ok", { status: 200 })) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Fired {
  answered: boolean;
  answer: Promise<Response> | null;
}
function fire(url: string, mode: string, method = "GET"): Fired {
  const result: Fired = { answered: false, answer: null };
  handlers["fetch"]!({
    request: { url, mode, method },
    respondWith: (p: Promise<Response>): void => { result.answered = true; result.answer = p; },
  });
  return result;
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 10));
}

describe("service worker install", () => {
  test("pre-caches the shell's hashed assets read from the served HTML", async () => {
    // First visit: page assets load before the worker controls the page,
    // so they can only be cached at install time, from the HTML's own
    // asset URLs. Observed live otherwise: offline right after visit 1
    // rendered the cached shell with no JavaScript (drill, 2026-12-05).
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u === "https://app.test/" || u === "/") {
        return new Response(
          '<html><head><link rel="stylesheet" href="/app.css">' +
          '<script type="module" src="/assets/index-abc123.js"></script></head></html>',
          { status: 200 },
        );
      }
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    (handlers["install"] as (e: { waitUntil: (p: Promise<unknown>) => void }) => void)({
      waitUntil: (p: Promise<unknown>) => { void p; },
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(stored.has("/")).toBe(true); // from addAll(PAGES)
    expect(stored.has("/driver")).toBe(true);
    expect(stored.has("/app.css")).toBe(true);
    expect(stored.has("/assets/index-abc123.js")).toBe(true);
  });
});

describe("service worker cache bounds", () => {
  test("navigations cache their page response", async () => {
    const f = fire("https://app.test/driver", "navigate");
    expect(f.answered).toBe(true);
    const res = await f.answer!;
    expect(res.status).toBe(200);
    await settle();
    expect(stored.has("/driver")).toBe(true);
  });

  test("api paths are never handled (no respondWith, no cache entry)", () => {
    const f = fire("https://app.test/api/jobs", "cors");
    expect(f.answered).toBe(false);
    expect(stored.has("/api/jobs")).toBe(false);
  });

  test("45 distinct hashed assets cap the cache at 40, oldest out first", async () => {
    for (let i = 0; i < 45; i += 1) {
      const f = fire(`https://app.test/assets/h${i}-${i * 7}.js`, "same-origin");
      expect(f.answered).toBe(true);
      await f.answer!;
    }
    await settle();
    expect(stored.size).toBe(40);
    expect(stored.has("/assets/h0-0.js")).toBe(false);
    expect(stored.has("/assets/h44-308.js")).toBe(true);
  });

  test("non-GET requests are never intercepted or cached", () => {
    const f = fire("https://app.test/driver", "same-origin", "POST");
    expect(f.answered).toBe(false);
  });

  test("non-OK responses are not stored in the cache", async () => {
    stored.clear();
    globalThis.fetch = (async () => new Response("err", { status: 503 })) as unknown as typeof fetch;
    const f = fire("https://app.test/assets/broken-1.js", "same-origin");
    expect(f.answered).toBe(true);
    const res = await f.answer!;
    expect(res.status).toBe(503);
    await settle();
    expect(stored.has("/assets/broken-1.js")).toBe(false);
  });

  test("offline navigation to a dispatch query falls back to the cached root shell", async () => {
    stored.clear();
    stored.set("/", new Response("<html>shell</html>", { status: 200 }));
    globalThis.fetch = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    const f = fire("https://app.test/driver?dispatch=J101", "navigate");
    expect(f.answered).toBe(true);
    const res = await f.answer!;
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("shell");
  });
});
