
import { useMemo, useState } from "preact/hooks";
import type { JSX } from "preact";
import { pollView, usePolling } from "../hooks/usePolling";
import {
  currentQueueCount,
  fetchBoard,
  getSimulateOffline,
  mintNonce,
  replayOnRestore,
  setSimulateOffline,
  submitEvent,
  type BoardJob,
  type SubmitOutcome,
} from "../lib/api";
import { StateBadges } from "../components/StateBadge";
import { SaveRetry } from "../components/SaveRetry";
import { DEMO_PIN } from "../config/locality";
import { useI18n } from "../lib/i18n";

interface CloseDraft {
  job_id: string;
  payload: Record<string, unknown>;
  client_nonce: string;
}

export function PlantPage(): JSX.Element {
  const { data: board, error: boardErr, refresh: refreshBoard } = usePolling(fetchBoard, 5000);
  const view = pollView(board, boardErr);
  const { data: queued, refresh: refreshQueue } = usePolling(currentQueueCount, 3000);
  // Include Disputed jobs so the plant can close and recover geofence/mismatch disputes.
  const open = useMemo(
    () => (board ?? []).filter((j) => j.state !== "Verified"),
    [board],
  );
  const [needle, setNeedle] = useState("");
  const [received, setReceived] = useState("4.4");
  const [pin, setPin] = useState("");
  const [gridCut, setGridCut] = useState(getSimulateOffline);
  const [pending, setPending] = useState<CloseDraft | null>(null);
  const [closeError, setCloseError] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [simText, setSimText] = useState("SOLICITAR");
  const [simReply, setSimReply] = useState("");
  const { t } = useI18n();

  const matches = needle.trim() === "" ? open :
    open.filter((j: BoardJob) =>
      j.job_id.toLowerCase() === needle.trim().toLowerCase()
      || j.plate.toLowerCase().includes(needle.trim().toLowerCase()));

  async function close(draft: CloseDraft): Promise<void> {
    const outcome: SubmitOutcome = await submitEvent({
      job_id: draft.job_id,
      event_type: "plant_ack",
      payload: draft.payload,
      client_nonce: draft.client_nonce,
      client_ts: Date.now(),
    });
    refreshQueue();
    if (!outcome.ok) {
      setCloseNote("");
      if (outcome.reason === "rejected") {
        setPending(null);
        setCloseError(outcome.message);
        return;
      }
      setCloseError("");
      setPending(draft);
      return;
    }
    setCloseError("");
    setPending(null);
    setCloseNote(outcome.queued ? t("drv_queued_note") : t("plant_confirmed"));
    if (!outcome.queued) refreshBoard();
  }

  function submitClose(jobId: string): void {
    const n = Number(received.replace(",", "."));
    if (!Number.isFinite(n) || !(n > 0) || pin.trim() === "") {
      setCloseNote("");
      setCloseError(t("plant_missing"));
      return;
    }
    setCloseError("");
    setCloseNote("");
    void close({
      job_id: jobId,
      payload: { m3: n, pin: pin.trim(), source: "ptar_pin" },
      client_nonce: mintNonce(),
    });
  }

  async function runSim(): Promise<void> {
    try {
      const res = await fetch("/api/debug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "whatsapp_sim", body: simText }),
      });
      const body = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      setSimReply(body.reply ?? body.error ?? `error ${res.status}`);
      if (res.ok) refreshBoard();
    } catch {
      setSimReply(t("sim_err"));
    }
  }

  return (
    <>
      <h1 className="text-2xl sm:text-4xl">{t("plant_title")}</h1>
      <p>
        {t("plant_sub")}
      </p>
      {gridCut ? (
        <p className="badge badge-note" role="status">
          {t("plant_gridcut")}
        </p>
      ) : null}
      {/* a dead fetch is not "no open jobs" — say the connection is down */}
      {view.state === "down_never" ? <p className="badge badge-warn" role="alert">{t("conn_lost")}</p> : null}
      {view.state === "down_stale" ? <p className="badge badge-warn" role="alert">{t("conn_lost_stale")}</p> : null}
      {(queued ?? 0) > 0 ? <p className="badge badge-note" role="status">{queued} {t("plant_queued")}</p> : null}
      {pending !== null ? (
        <SaveRetry message={t("plant_retry_close")} onRetry={() => void close(pending)} />
      ) : null}
      {closeError !== "" ? <p className="badge badge-warn" role="alert">{closeError}</p> : null}
      {closeNote !== "" ? <p role="status">{closeNote}</p> : null}

      <div className="panel">
        <label>
          {t("plant_search")}{" "}
          <input
            value={needle} onInput={(e) => setNeedle((e.target as HTMLInputElement).value)}
            placeholder="SAMPLE-104 / H01" aria-label={t("plant_search")}
            style={{ width: "14rem" }}
          />
        </label>
        {view.state === "server" && board === null ? (
          <p className="muted" role="status" style={{ marginTop: "0.75rem" }}>{t("loading")}</p>
        ) : matches.length === 0 && view.state !== "down_never" ? (
          <p className="muted" style={{ marginTop: "0.75rem" }}>{t("plant_empty")}</p>
        ) : (
          <>
            <div className="overflow-x-auto hidden lg:block">
              <table style={{ marginTop: "0.75rem" }} aria-label={t("plant_title")}>
                <thead>
                  <tr>
                    <th scope="col">{t("th_job")}</th><th scope="col">{t("th_property")}</th><th scope="col">{t("th_plate")}</th>
                    <th scope="col">{t("th_declared")}</th><th scope="col">{t("th_state")}</th><th scope="col">{t("th_confirm")}</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((j) => (
                    <tr key={j.job_id}>
                      <td>{j.job_id}</td>
                      <td>{j.property_name}</td>
                      <td>{j.plate}</td>
                      <td>{j.declared_m3 === null ? t("unknown") : j.declared_m3.toFixed(1)}</td>
                      <td><StateBadges state={j.state} badges={j.badges} stale={j.stale_warning} reason={j.dispute_reason} /></td>
                      <td>
                        <button type="button" onClick={() => submitClose(j.job_id)} aria-label={`${t("plant_close")} ${j.job_id}`}>
                          {t("plant_close")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lg:hidden stack" style={{ marginTop: "0.75rem" }} aria-label={t("plant_title")}>
              {matches.map((j) => (
                <div key={j.job_id} className="jobcard">
                  <div className="inline" style={{ justifyContent: "space-between", width: "100%" }}>
                    <strong>{j.property_name}</strong>
                    <StateBadges state={j.state} badges={j.badges} stale={j.stale_warning} flash={false} reason={j.dispute_reason} />
                  </div>
                  <p className="muted" style={{ margin: "0.15rem 0" }}>
                    <small>#{j.job_id} · {t("th_plate")}: {j.plate} · {j.declared_m3 === null ? t("unknown") : `${j.declared_m3.toFixed(1)} m³`}</small>
                  </p>
                  <p style={{ margin: "0.15rem 0" }}>
                    <small className="muted">{t("th_ptar")}: {j.ptar_name}</small>
                  </p>
                  <button type="button" onClick={() => submitClose(j.job_id)} aria-label={`${t("plant_close")} ${j.job_id}`}>
                    {t("plant_close")}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="panel stack">
        <div className="inline">
          <label>
            {t("plant_m3")}{" "}
            <input inputMode="decimal" value={received} onInput={(e) => setReceived((e.target as HTMLInputElement).value)}
              aria-label={t("plant_m3")} style={{ width: "7rem" }} />
          </label>
          <label>
            {t("plant_pin")}{" "}
            <input inputMode="numeric" value={pin} onInput={(e) => setPin((e.target as HTMLInputElement).value)}
              placeholder={DEMO_PIN} aria-label={t("plant_pin")} style={{ width: "7rem" }} />
          </label>
        </div>
        <label className="hascheckbox">
          <input type="checkbox" checked={gridCut}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setGridCut(checked);
              setSimulateOffline(checked);
              if (!checked) replayOnRestore(() => { refreshQueue(); refreshBoard(); });
            }}
            aria-label={t("plant_gridcut_s")} />
          {" "}{t("plant_gridcut_s")} <small>→ {t("plant_gridcut_s2")}</small>
        </label>
      </div>

      <div className="panel stack">
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void runSim(); }}>
          <label>
            {t("sim_title")}{" "}
            <input value={simText} onInput={(e) => setSimText((e.target as HTMLInputElement).value)}
              aria-label={t("sim_title")} style={{ width: "16rem" }} />
          </label>
          <button type="submit" aria-label={t("sim_send")}>{t("sim_send")}</button>
        </form>
        {simReply !== "" ? <p role="status"><strong>{t("sim_reply")}</strong> {simReply}</p> : null}
      </div>
    </>
  );
}
