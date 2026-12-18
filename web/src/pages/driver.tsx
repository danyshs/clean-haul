
import { useCallback, useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import { usePolling } from "../hooks/usePolling";
import {
  currentQueueCount,
  fetchJob,
  getInjectedDropoff,
  mintNonce,
  submitEvent,
  type SubmitOutcome,
} from "../lib/api";
import { navigate } from "../app";
import { StateBadges } from "../components/StateBadge";
import { SaveRetry } from "../components/SaveRetry";
import { DEMO_PICKUP_GPS, PTAR_COORD } from "../config/locality";
import { useI18n } from "../lib/i18n";
import type { BoardJob } from "../lib/board";
import type { Coord } from "../lib/geo";

interface Draft {
  job_id: string;
  event_type: "picked_up" | "arrival_ping" | "dropoff_gps";
  payload: Record<string, unknown>;
  client_nonce: string;
}

type LoadStatus = "idle" | "loading" | "loaded" | "not_found" | "error";

function dispatchFromSearch(search: string): string {
  return (new URLSearchParams(search).get("dispatch") ?? "").trim().toUpperCase();
}

export function DriverPage({ search }: { search: string }): JSX.Element {
  const dispatch = dispatchFromSearch(search);
  const [job, setJob] = useState<BoardJob | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(dispatch === "" ? "idle" : "loading");
  const [declared, setDeclared] = useState("4.5");
  const [deviceGps, setDeviceGps] = useState<Coord | null>(null);
  const [pending, setPending] = useState<Draft | null>(null);
  const [note, setNote] = useState("");
  const queue = usePolling(currentQueueCount, 3000);
  const queuedCount = queue.data ?? 0;
  const { t } = useI18n();

  const refresh = useCallback((): void => {
    if (dispatch === "") return;
    void fetchJob(dispatch)
      .then((j) => {
        if (j === null) {
          setJob(null);
          setLoadStatus("not_found");
        } else {
          setJob(j);
          setLoadStatus("loaded");
        }
      })
      .catch(() => { setLoadStatus((prev) => (prev === "loaded" ? "loaded" : "error")); });
  }, [dispatch]);

  useEffect(() => {
    setJob(null);
    setPending(null);
    setNote("");
    if (dispatch === "") {
      setLoadStatus("idle");
      return;
    }
    setLoadStatus("loading");
    let cancelled = false;
    void fetchJob(dispatch)
      .then((j) => {
        if (cancelled) return;
        if (j === null) {
          setLoadStatus("not_found");
          return;
        }
        setJob(j);
        setLoadStatus("loaded");
        if (j.declared_m3 !== null) setDeclared(String(j.declared_m3));
      })
      .catch(() => {
        if (!cancelled) setLoadStatus("error");
      });
    return () => { cancelled = true; };
  }, [dispatch]);

  const send = useCallback(async (draft: Draft): Promise<boolean> => {
    const outcome: SubmitOutcome = await submitEvent({
      job_id: draft.job_id,
      event_type: draft.event_type,
      payload: draft.payload,
      client_nonce: draft.client_nonce,
      client_ts: Date.now(),
    });
    queue.refresh();
    if (!outcome.ok) {
      if (outcome.reason === "rejected") {
        setPending(null);
        setNote(outcome.message);
        return false;
      }
      setPending(draft);
      return false;
    }
    setPending(null);
    setNote(outcome.queued ? t("drv_queued_note") : t("drv_sent"));
    if (!outcome.queued) refresh();
    return true;
  }, [queue, refresh, t]);

  const m3 = (): number | null => {
    const n = Number(declared.replace(",", "."));
    return declared.trim() === "" || !Number.isFinite(n) || !(n > 0) ? null : n;
  };

  function recogido(): void {
    if (dispatch === "") { setNote(t("drv_missing")); return; }
    const payload: Record<string, unknown> = {
      m3: m3(),
      lat: DEMO_PICKUP_GPS.lat,
      lng: DEMO_PICKUP_GPS.lng,
    };
    if (deviceGps !== null) payload.device_gps = deviceGps;
    void send({ job_id: dispatch, event_type: "picked_up", payload, client_nonce: mintNonce() });
  }

  async function llegada(): Promise<void> {
    if (dispatch === "") { setNote(t("drv_missing")); return; }
    const drop = getInjectedDropoff() ?? PTAR_COORD;
    const dropOk = await send({
      job_id: dispatch,
      event_type: "dropoff_gps",
      payload: { lat: drop.lat, lng: drop.lng },
      client_nonce: mintNonce(),
    });
    if (!dropOk) return;
    await send({
      job_id: dispatch,
      event_type: "arrival_ping",
      payload: {},
      client_nonce: mintNonce(),
    });
  }

  function captureDeviceGps(): void {
    if (!("geolocation" in navigator)) { setNote(t("drv_no_gps")); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => setDeviceGps({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setNote(t("drv_gps_fail")),
    );
  }

  const dispatchSummary =
    loadStatus === "loaded" && job !== null ? `— ${job.property_name} → ${job.ptar_name}`
    : loadStatus === "not_found" ? `— ${t("drv_not_found")}`
    : loadStatus === "error" ? `— ${t("drv_load_err")}`
    : `— ${t("drv_loading")}`;

  return (
    <>
      <h1 className="text-2xl sm:text-4xl">{t("drv_title")}</h1>
      {dispatch !== "" ? (
        <p>
          <strong>{dispatch}</strong> {dispatchSummary}
        </p>
      ) : (
        <p>{t("drv_open_hint")} <code>?dispatch=J101</code> {t("drv_open_hint2")}</p>
      )}
      <DispatchBox onGo={(id) => navigate(`/driver?dispatch=${encodeURIComponent(id)}`)} />
      {queuedCount > 0 ? (
        <p className="badge badge-note" role="status">
          {queuedCount} {t("drv_queued")}
        </p>
      ) : null}
      {pending !== null ? (
        <SaveRetry message={t("drv_retry_draft")} onRetry={() => void send(pending)} />
      ) : null}
      <div className="panel stack">
        <label>
          {t("drv_m3")}
          <input
            inputMode="decimal" value={declared}
            onInput={(e) => setDeclared((e.target as HTMLInputElement).value)}
            aria-label={t("drv_m3")}
            style={{ marginLeft: "0.5rem", width: "7rem" }}
          />
        </label>
        <p className="muted">
          {t("drv_gps_note")}
        </p>
        <div className="inline">
          <button type="button" onClick={recogido} aria-label={t("drv_pickup")}>{t("drv_pickup")}</button>
          <button type="button" onClick={() => void llegada()} aria-label={t("drv_arrival")}>{t("drv_arrival")}</button>
          <button type="button" onClick={captureDeviceGps} aria-label={t("drv_gps_btn")}>{t("drv_gps_btn")}</button>
        </div>
        {deviceGps !== null ? (
          <p className="jlist">{t("drv_telemetry")} {deviceGps.lat.toFixed(4)}, {deviceGps.lng.toFixed(4)}</p>
        ) : null}
        {job !== null ? (
          <p><StateBadges state={job.state} badges={job.badges} stale={job.stale_warning} reason={job.dispute_reason} /></p>
        ) : null}
        {note ? <p role="status">{note}</p> : null}
      </div>
    </>
  );
}

function DispatchBox({ onGo }: { onGo: (id: string) => void }): JSX.Element {
  const [id, setId] = useState("");
  const { t } = useI18n();
  return (
    <form
      className="inline"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = id.trim().toUpperCase();
        if (trimmed !== "") onGo(trimmed);
      }}
    >
      <label>
        {t("drv_dispatch")}{" "}
        <input
          value={id} onInput={(e) => setId((e.target as HTMLInputElement).value)} placeholder="J101"
          aria-label={t("drv_dispatch")} style={{ width: "7rem" }}
        />
      </label>
      <button type="submit" aria-label={t("drv_open")}>{t("drv_open")}</button>
    </form>
  );
}
