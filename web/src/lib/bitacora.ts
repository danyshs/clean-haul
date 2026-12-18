
import type { BoardJob } from "./board";

export const COLUMNS = [
  "Fecha retiro",
  "Fecha recepción",
  "m³ declarados",
  "m³ recibidos",
  "Propiedad",
  "Transportista",
  "Placa",
  "PTAR receptor",
  "Estado",
  "Job ID",
] as const;

export function bitacoraRows(jobs: BoardJob[]): (string | number | null)[][] {
  return jobs.map((j) => [
    j.picked_at === null ? "" : new Date(j.picked_at).toISOString(),
    j.received_at === null ? "" : new Date(j.received_at).toISOString(),
    j.declared_m3,
    j.received_m3,
    j.property_name,
    j.hauler_name,
    j.plate,
    j.ptar_name,
    j.state,
    j.job_id,
  ]);
}

function csvCell(v: string | number | null): string {
  if (v === null) return "";
  const raw = String(v);
  // Neutralize spreadsheet formula prefixes on text values.
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function bitacoraCsv(jobs: BoardJob[]): string {
  const head = COLUMNS.join(",");
  const rows = bitacoraRows(jobs).map((r) => r.map(csvCell).join(","));
  return [head, ...rows].join("\n");
}

export function bitacoraJson(jobs: BoardJob[]): string {
  return JSON.stringify(
    { columnas: COLUMNS, filas: bitacoraRows(jobs) },
    undefined,
    2,
  );
}
