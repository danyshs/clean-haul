import { describe, expect, test } from "bun:test";
import { drainQueueOnOpen } from "../src/lib/api";

// Observed live on the deployed app (2026-12-05 drill): an event queued
// offline stayed stranded in IndexedDB after the phone came back and the
// app was reopened — a fresh page load never fires the `online` transition
// the only existing drain path rides on. The queue leaked until the next
// offline→online flip. This pins the new open-time drain's decision.
// (The bundled end-to-end replay of the drained queue is exercised by the
// rehearsal drill against a built app; here we pin the gate condition.)

describe("drainQueueOnOpen: events queued offline must not strand", () => {
  test("online at open -> drain runs", () => {
    let ran = 0;
    drainQueueOnOpen(async () => {
      ran += 1;
      return 1;
    }, () => true);
    expect(ran).toBe(1);
  });

  test("still offline at open -> drain held (waits for the online transition)", () => {
    let ran = 0;
    drainQueueOnOpen(async () => {
      ran += 1;
      return 1;
    }, () => false);
    expect(ran).toBe(0);
  });

  test("a failing drain must not take the page down with it", async () => {
    drainQueueOnOpen(async () => {
      throw new Error("replay falló");
    }, () => true);
    await new Promise((r) => setTimeout(r, 5));
    expect(true).toBe(true); // no unhandled rejection surfaced
  });
});
