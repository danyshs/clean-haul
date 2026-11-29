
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

function dispatchFromUrl(): string {
  return new URLSearchParams(window.location.search).get("dispatch") ?? "";
}

export function DriverPage(): JSX.Element {
  const dispatch = dispatchFromUrl();
  const [job, setJob] = useState<BoardJob | null>(null);
  const [declared, setDeclared] = useState("4.5");
  const [deviceGps, setDeviceGps] = useState<Coord | null>(null);
  const [pending, setPending] = useState<Draft | null>(null);
  const [note, setNote] = useState("");
  const queue = usePolling(currentQueueCount, 3000);
  const queuedCount = queue.data ?? 0;
  const { t } = useI18n();

  const refresh = useCallback((): void => {
    if (dispatch === "") return;
    void fetchJob(dispatch).then((j) => { if (j !== null) setJob(j); }).catch(() => undefined);
  }, [dispatch]);

  useEffect(() => {
    if (dispatch === "") return;
    let cancelled = false;
    void fetchJob(dispatch)
      .then((j) => {
        if (cancelled || j === null) return;
        setJob(j);
        if (j.declared_m3 !== null) setDeclared(String(j.declared_m3));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [dispatch]);

  const send = useCallback(async (draft: Draft): Promise<void> => {
    const outcome: SubmitOutcome = await submitEvent({
      job_id: draft.job_id,
      event_type: draft.event_type,
      payload: draft.payload,
      client_nonce: draft.client_nonce,
      client_ts: Date.now(),
    });
    if (!outcome.ok) {
      setPending(draft);
      return;
    }
    setPending(null);
    setNote(outcome.queued ? t("drv_queued_note") : t("drv_sent"));
    refresh();
  }, [refresh, t]);

  const m3 = (): number | null => {
    const n = Number(declared.replace(",", "."));
    return declared.trim() === "" || !(n > 0) ? null : n;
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

  function llegada(): void {
    if (dispatch === "") { setNote(t("drv_missing")); return; }
    const drop = getInjectedDropoff() ?? PTAR_COORD;
    void send({ job_id: dispatch, event_type: "dropoff_gps", payload: { lat: drop.lat, lng: drop.lng }, client_nonce: mintNonce() });
    setTimeout(() => {
      void send({ job_id: dispatch, event_type: "arrival_ping", payload: {}, client_nonce: mintNonce() });
    }, 700);
  }

  function captureDeviceGps(): void {
    if (!("geolocation" in navigator)) { setNote(t("drv_no_gps")); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => setDeviceGps({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setNote(t("drv_gps_fail")),
    );
  }

  return (
    <>
      <h1 className="text-2xl sm:text-4xl">{t("drv_title")}</h1>
      {dispatch !== "" ? (
        <p>
          <strong>{dispatch}</strong>{" "}
          {job === null ? `— ${t("drv_loading")}` : `— ${job.property_name} → ${job.ptar_name}`}
        </p>
      ) : (
        <p>{t("drv_open_hint")} <code>?dispatch=J101</code> {t("drv_open_hint2")}</p>
      )}
      <DispatchBox onGo={(id) => { window.location.href = `/driver?dispatch=${encodeURIComponent(id)}`; }} />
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
            aria-label="Metros cúbicos declarados"
            style={{ marginLeft: "0.5rem", width: "7rem" }}
          />
        </label>
        <p className="muted">
          {t("drv_gps_note")}
        </p>
        <div className="inline">
          <button onClick={recogido} aria-label="Confirmar recogida de carga">{t("drv_pickup")}</button>
          <button onClick={llegada} aria-label="Confirmar llegada a la PTAR">{t("drv_arrival")}</button>
          <button onClick={captureDeviceGps} aria-label="Capturar GPS del dispositivo (solo telemetría visible)">{t("drv_gps_btn")}</button>
        </div>
        {deviceGps !== null ? (
          <p className="jlist">{t("drv_telemetry")} {deviceGps.lat.toFixed(4)}, {deviceGps.lng.toFixed(4)}</p>
        ) : null}
        {job !== null ? <p><StateBadges state={job.state} badges={job.badges} stale={job.stale_warning} /></p> : null}
        {note ? <p role="status">{note}</p> : null}
      </div>
    </>
  );
}

function DispatchBox({ onGo }: { onGo: (id: string) => void }): JSX.Element {
  const [id, setId] = useState("");
  const { t } = useI18n();
  return (
    <form className="inline" onSubmit={(e) => { e.preventDefault(); if (id !== "") onGo(id); }}>
      <label>
        {t("drv_dispatch")}{" "}
        <input
          value={id} onInput={(e) => setId((e.target as HTMLInputElement).value)} placeholder="J101"
          aria-label="Job ID de despacho" style={{ width: "7rem" }}
        />
      </label>
      <button type="submit" aria-label="Abrir el trabajo">{t("drv_open")}</button>
    </form>
  );
}
