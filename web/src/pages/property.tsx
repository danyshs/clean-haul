
import { useMemo, useState } from "preact/hooks";
import type { JSX } from "preact";
import { pollView, usePolling } from "../hooks/usePolling";
import { fetchBoard } from "../lib/api";
import { StateBadges, useJustChanged } from "../components/StateBadge";
import { ENTITIES } from "../config/sampleData";
import {
  bitacoraCsv,
  bitacoraJson,
  bitacoraRows,
  COLUMNS,
} from "../lib/bitacora";
import { useI18n } from "../lib/i18n";

function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function PropertyPage(): JSX.Element {
  const { data: board, error: boardErr } = usePolling(fetchBoard, 5000);
  const view = pollView(board, boardErr);
  const tripsFresh = useJustChanged(board ?? []);
  const properties = useMemo(() => ENTITIES.filter((e) => e.kind === "property"), []);
  const haulers = useMemo(() => ENTITIES.filter((e) => e.kind === "hauler"), []);
  const ptars = useMemo(() => ENTITIES.filter((e) => e.kind === "ptar"), []);
  const [form, setForm] = useState({ property_id: properties[0]?.id ?? "", hauler_id: haulers[0]?.id ?? "", ptar_id: ptars[0]?.id ?? "", declared_m3: "" });
  const [msg, setMsg] = useState("");
  const { t, lang } = useI18n();

  const verified = (board ?? []).filter((j) => j.state === "Verified" && j.badges.length === 0);
  const visible = useMemo(() => {
    const b = board ?? [];

    const selected = new Set(b.filter((j) => j.property_id === form.property_id).map((j) => j.job_id));
    for (const j of verified) selected.add(j.job_id);
    return b.filter((j) => selected.has(j.job_id));
  }, [board, form.property_id, verified]);

  async function createJob(): Promise<void> {
    const declared = form.declared_m3.trim() === "" ? null : Number(form.declared_m3.replace(",", "."));
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_id: form.property_id,
        hauler_id: form.hauler_id,
        ptar_id: form.ptar_id,
        declared_m3: declared !== null && declared > 0 ? declared : null,
      }),
    });
    const body = (await res.json()) as { job_id?: string; error?: string };
    setMsg(res.ok ? (lang === "es" ? `Trabajo ${body.job_id} solicitado.` : `Job ${body.job_id} requested.`) : (body.error ?? `error ${res.status}`));
  }

  return (
    <>
      <h1 className="text-2xl sm:text-4xl">{t("prop_title")}</h1>
      <p>
        {t("prop_sub")}
        <br />
        <small>{t("prop_note")}</small>
      </p>
      {/* a dead fetch is not an empty bitácora — say the connection is down */}
      {view.state === "down_never" ? <p className="badge badge-warn" role="alert">{t("conn_lost")}</p> : null}
      {view.state === "down_stale" ? <p className="badge badge-warn" role="alert">{t("conn_lost_stale")}</p> : null}

      <div className="panel noprint">
        <h2 style={{ marginTop: 0 }}>{t("prop_request")}</h2>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void createJob(); }}>
          <label>
            {t("prop_select_prop")}{" "}
            <select value={form.property_id} onChange={(e) => setForm({ ...form, property_id: (e.target as HTMLSelectElement).value })} aria-label="Propiedad solicitante">
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>
            {t("prop_select_hauler")}{" "}
            <select value={form.hauler_id} onChange={(e) => setForm({ ...form, hauler_id: (e.target as HTMLSelectElement).value })} aria-label="Transportista">
              {haulers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </label>
          <label>
            {t("prop_select_ptar")}{" "}
            <select value={form.ptar_id} onChange={(e) => setForm({ ...form, ptar_id: (e.target as HTMLSelectElement).value })} aria-label="PTAR receptora">
              {ptars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>
            {t("prop_m3")}{" "}
            <input inputMode="decimal" value={form.declared_m3} onChange={(e) => setForm({ ...form, declared_m3: (e.target as HTMLInputElement).value })} aria-label="Metros cúbicos declarados" style={{ width: "7rem" }} />
          </label>
          <button type="submit" aria-label="Solicitar retiro">{t("prop_submit")}</button>
          {msg !== "" ? <p role="status">{msg}</p> : null}
        </form>
      </div>

      <div className="panel">
        <div className="inline">
          <h2 style={{ margin: 0 }}>{t("prop_bitacora")}</h2>
          <button className="noprint" onClick={() => download("bitacora.json", bitacoraJson(visible), "application/json")} aria-label="Exportar JSON">JSON</button>
          <button className="noprint" onClick={() => download("bitacora.csv", bitacoraCsv(visible), "text/csv")} aria-label="Exportar CSV">CSV</button>
          <button className="noprint" onClick={() => window.print()} aria-label="Imprimir bitácora">{t("prop_print")}</button>
        </div>
        <div className="overflow-x-auto hidden lg:block">
          <table style={{ marginTop: "0.75rem" }} aria-label="Bitácora de cadena de custodia">
            <thead>
              <tr>{COLUMNS.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
            </thead>
            <tbody>
              {bitacoraRows(visible).map((r, i) => (
                <tr key={visible[i]!.job_id}>
                  {r.map((c, k) => <td key={k}>{c === null ? "—" : String(c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        { }
        <div className="lg:hidden stack" style={{ marginTop: "0.75rem" }} aria-label="Bitácora de cadena de custodia">
          {bitacoraRows(visible).map((r, i) => (
            <div key={visible[i]!.job_id} className="jobcard">
              <strong className="muted" style={{ fontWeight: 600 }}><small># {visible[i]!.job_id}</small></strong>
              {r.map((c, k) => (
                <p key={k} style={{ margin: "0.1rem 0" }}>
                  <small>{COLUMNS[k]}:</small>{" "}
                  {c === null ? "—" : (typeof c === "string" && /^\d{4}-\d{2}-\d{2}T/.test(c) ? c.replace("T", " ").slice(0, 16) : String(c))}
                </p>
              ))}
            </div>
          ))}
        </div>
      </div>

      <h2>{t("prop_trips")}</h2>
      <table aria-label="Estado de viajes de la propiedad">
        <thead>
          <tr><th scope="col">{t("th_job")}</th><th scope="col">m³</th><th scope="col">{t("th_state")}</th></tr>
        </thead>
        <tbody>
          {(board ?? []).filter((j) => j.property_id === form.property_id).map((j) => (
            <tr key={j.job_id} className={tripsFresh.has(j.job_id) ? "row-changed" : undefined}>
              <td>{j.job_id}</td>
              <td>{j.declared_m3 === null ? t("unknown") : j.declared_m3.toFixed(1)}</td>
              <td><StateBadges state={j.state} badges={j.badges} stale={j.stale_warning} flash={tripsFresh.has(j.job_id)} reason={j.dispute_reason} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted noprint"><small>{t("prop_legend")}</small></p>
    </>
  );
}
