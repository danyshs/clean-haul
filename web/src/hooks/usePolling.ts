
import { useCallback, useEffect, useRef, useState } from "preact/hooks";

export interface PollState<T> {
  data: T | null;
  error: string | null;
  refresh: () => void;
}

// A failed poll must never read as "no data": the board's empty-state and the
// plant table are only honest when the API actually answered. Pages switch on
// this; the raw exception stays in `error` for the console, never the screen.
export type PollView =
  | { state: "server" }
  | { state: "down_never" }
  | { state: "down_stale" };

export function pollView<T>(data: T | null, error: string | null): PollView {
  if (error === null) return { state: "server" };
  return data === null ? { state: "down_never" } : { state: "down_stale" };
}

export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs: number,
): PollState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const d = await fetcherRef.current();
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    }
    void run();
    const id = setInterval(run, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [intervalMs, tick]);

  return { data, error, refresh };
}
