import { afterEach, beforeEach, describe, expect, test } from "bun:test";

// Drive the real public/sw.js: stub enough of the ServiceWorkerGlobalScope,
// then fire captured fetch events at a fake Cache. Requests are plain
// objects — the handler only reads .url and .mode.
type FetchHandler = (e: { request: { url: string; mode: string }; respondWith: (p: Promise<Response>) => void }) => void;
const handlers: Record<string, FetchHandler> = {};

const stored = new Map<string, Response>();
const fakeCache = {
  put: async (req: { url: string }, res: Response): Promise<void> => {
    stored.set(new URL(req.url).pathname, res);
  },
  keys: async (): Promise<string[]> => [...stored.keys()],
  delete: async (k: string): Promise<boolean> => stored.delete(k),
};
const fakeCaches = {
  open: async (): Promise<typeof fakeCache> => fakeCache,
  match: async (): Promise<Response | undefined> => undefined,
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
function fire(url: string, mode: string): Fired {
  const result: Fired = { answered: false, answer: null };
  handlers["fetch"]!({
    request: { url, mode },
    respondWith: (p: Promise<Response>): void => { result.answered = true; result.answer = p; },
  });
  return result;
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 10));
}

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
});
