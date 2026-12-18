
import { useState } from "preact/hooks";
import type { JSX } from "preact";
import {
  getForceSaveFailure,
  getInjectedDropoff,
  getSimulateOffline,
  replayOnRestore,
  setForceSaveFailure,
  setInjectedDropoff,
  setSimulateOffline,
} from "../lib/api";
import { navigate } from "../app";
import { DISPUTE_DROPOFF, PTAR_COORD } from "../config/locality";
import { useI18n } from "../lib/i18n";

const SCENARIO_KEYS: { n: number; key: "dbg_s1" | "dbg_s2" | "dbg_s3" | "dbg_s4" | "dbg_s5" | "dbg_s6" }[] = [
  { n: 1, key: "dbg_s1" },
  { n: 2, key: "dbg_s2" },
  { n: 3, key: "dbg_s3" },
  { n: 4, key: "dbg_s4" },
  { n: 5, key: "dbg_s5" },
  { n: 6, key: "dbg_s6" },
];

async function postDebug(payload: Record<string, unknown>): Promise<void> {
  const res = await fetch("/api/debug", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => ({}))) as { job_id?: string; error?: string };
  if (!res.ok) throw new Error(body.error ?? `debug ${res.status}`);
  if (typeof body.job_id === "string") {
    navigate(`/driver?dispatch=${encodeURIComponent(body.job_id)}`);
  }
}

export function DebugBar({ onDone }: { onDone: () => void }): JSX.Element {
  const [offline, setOffline] = useState(getSimulateOffline);
  const [fail, setFail] = useState(getForceSaveFailure);
  const [farGps, setFarGps] = useState(() => getInjectedDropoff() !== null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>("");
  const { t } = useI18n();

  async function run(payload: Record<string, unknown>, noteText: string): Promise<void> {
    setBusy(true);
    setNote("");
    try {
      await postDebug(payload);
      setNote(noteText);
      onDone();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details id="debugbar" className="tool" aria-label={t("dbg_title")}>
      <summary>{t("dbg_title")}</summary>
      <div className="inline">
        <strong>{t("dbg_samples")}</strong>
        {SCENARIO_KEYS.map((s) => (
          <button key={s.n} type="button" disabled={busy} onClick={() => run({ action: "mint_scenario", scenario: s.n }, "")} aria-label={`${t(s.key)} — ${t("dbg_mint_aria")}`}>{t(s.key)}</button>
        ))}
        <button type="button" disabled={busy} onClick={() => run({ action: "stale_inject" }, "")} aria-label={t("dbg_stale")}>{t("dbg_stale")}</button>
        <button type="button" disabled={busy} onClick={() => run({ action: "reset" }, t("dbg_reset_done"))} aria-label={t("dbg_reset")}>{t("dbg_reset")}</button>
      </div>
      <div className="inline" style={{ marginTop: "0.5rem" }}>
        <label>
          <input
            type="checkbox"
            checked={offline}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setOffline(checked);
              setSimulateOffline(checked);
              if (!checked) replayOnRestore(onDone);
            }}
            aria-label={t("dbg_offline")}
          />{" "}{t("dbg_offline")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={fail}
            onChange={(e) => { setFail(e.currentTarget.checked); setForceSaveFailure(e.currentTarget.checked); }}
            aria-label={t("dbg_fail")}
          />{" "}{t("dbg_fail")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={farGps}
            onChange={(e) => { setFarGps(e.currentTarget.checked); setInjectedDropoff(e.currentTarget.checked ? DISPUTE_DROPOFF : null); }}
            aria-label={t("dbg_gps")}
          />{" "}{t("dbg_gps")}
        </label>
        <span className="muted">{note}</span>
      </div>
      <p style={{ margin: "0.5rem 0 0" }}><small>{t("dbg_note")} {PTAR_COORD.lat}, {PTAR_COORD.lng}.</small></p>
    </details>
  );
}
