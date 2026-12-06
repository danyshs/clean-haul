import { describe, expect, test } from "bun:test";
import { pollView } from "../src/hooks/usePolling";

// Observed live on the deployed board (2026-12-05, connection cut during
// the rehearsal drill): a fresh page load with the API unreachable rendered the
// "Sin trabajos aún" empty-state plus a raw "TypeError: Failed to catch" —
// a dead fetch masquerading as an empty database. pollView is the guard:
// pages may show their empty-state only when the API answered.

describe("pollView: connection loss is never empty-state", () => {
  test("API answered (or initial in-flight load) -> server", () => {
    expect(pollView([], null)).toEqual({ state: "server" });
    expect(pollView(null, null)).toEqual({ state: "server" });
  });

  test("fetch failed and nothing ever loaded -> down_never, not server", () => {
    expect(pollView(null, "TypeError: Failed to fetch")).toEqual({ state: "down_never" });
  });

  test("fetch failed but earlier data is still on screen -> down_stale", () => {
    expect(pollView([{ job_id: "H01" }], "TypeError: Failed to fetch")).toEqual({ state: "down_stale" });
  });

  test("generic type parameter: strings work the same way", () => {
    expect(pollView("junk", "net down")).toEqual({ state: "down_stale" });
  });
});
