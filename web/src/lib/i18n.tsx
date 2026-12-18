
import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import { STALE_WARNING_LABEL_ES } from "../config/locality";

export type Lang = "es" | "en";

const ES = {
  brand: "Clean Haul",
  nav_aria: "Cambiar de rol",
  nav_board: "Tablero",
  nav_property: "Propiedad",
  nav_driver: "Conductor",
  nav_plant: "Planta",
  nav_site: "Sitio del proyecto",
  loading: "Cargando…",
  board_title: "Tablero en vivo",
  board_sub: "Cadena de custodia de lodos sépticos",
  board_note: "Un trabajo pasa a Verified solo cuando la PTAR confirma la recepción.",
  board_empty: "Sin trabajos aún — usa «Restaurar muestra» en la barra demo.",
  board_table_aria: "Tablero de trabajos",
  conn_lost: "Sin conexión — no se pudo cargar. Reintentando…",
  conn_lost_stale: "Sin conexión — se muestra lo último recibido. Reintentando…",
  board_live: "Trabajos en vivo de jueces (copies):",
  unknown: "Desconocido",
  th_job: "Job ID", th_property: "Propiedad", th_hauler: "Transportista",
  th_plate: "Placa", th_declared: "m³ declarados", th_received: "m³ recibidos",
  th_ptar: "PTAR", th_state: "Estado", th_confirm: "Confirmar",
  badge_driver_offline: "Teléfono del conductor sin conexión",
  badge_self_attested: "Mismo operador — no verificado independientemente",
  badge_whatsapp_no_pin: "Cerrado vía WhatsApp — PIN no presentado",
  badge_disputed_recovered: "Disputa recuperada",
  stale_warning: STALE_WARNING_LABEL_ES,
  stale_short: "Sin llegada PTAR (>12h)",
  just_changed: "cambió",
  dbg_title: "Barra de demostración",
  dbg_samples: "Escenarios de muestra",
  dbg_mint_aria: "acuña copia",
  dbg_s1: "1 Ruta feliz", dbg_s2: "2 Teléfono muerto", dbg_s3: "3 Volumen faltante",
  dbg_s4: "4 Fuera de zona (12.4 km)", dbg_s5: "5 Corte eléctrico", dbg_s6: "6 Mismo operador",
  dbg_stale: "Antigüedad 13h", dbg_reset: "Restaurar muestra", dbg_reset_done: "Muestra restaurada",
  dbg_offline: "Simular sin conexión", dbg_fail: "Forzar falla de guardado",
  dbg_gps: "GPS lejano (12.4 km)",
  dbg_note: "Modo demo — cada clic acuña una copia nueva. Centro del radio:",
  drv_title: "Conductor",
  drv_loading: "cargando…",
  drv_not_found: "trabajo no encontrado",
  drv_load_err: "sin conexión al cargar el trabajo",
  drv_open_hint: "Abre un enlace de despacho con",
  drv_open_hint2: "o escribe un Job ID abajo.",
  drv_dispatch: "Despacho", drv_open: "Abrir",
  drv_queued: "en cola local — se enviará al reconectar",
  drv_m3: "m³ declarados en la recogida",
  drv_gps_note: "Ubicación demo (Tamarindo). El GPS del dispositivo es opcional y solo informativo — nunca decide el estado del trabajo.",
  drv_pickup: "Recogido", drv_arrival: "Llegada PTAR", drv_gps_btn: "GPS del dispositivo (opcional)",
  drv_telemetry: "Telemetría visible (solo despliegue):",
  drv_missing: "Falta el trabajo — usa un enlace de despacho.",
  drv_no_gps: "Este dispositivo no tiene GPS.",
  drv_gps_fail: "No se pudo leer el GPS del dispositivo.",
  drv_sent: "Enviado.", drv_queued_note: "En cola local — se enviará al reconectar.",
  save_not_saved: "No se guardó:", save_preserved: "Borrador conservado en pantalla.",
  save_retry: "Reintentar",
  save_retry_aria: "Reintentar guardado",
  drv_retry_draft: "tu borrador quedó en pantalla",
  prop_title: "Propiedad",
  prop_sub: "Estado de tus retiros y bitácora de cumplimiento (Decreto 39316-S, Art. 14).",
  prop_note: "La palabra del transportista solo cuenta cuando la PTAR confirma la recepción.",
  prop_request: "Solicitar retiro",
  prop_select_prop: "Propiedad", prop_select_hauler: "Transportista", prop_select_ptar: "PTAR receptora",
  prop_m3: "m³ declarados (opcional)",
  prop_submit: "Solicitar",
  prop_bad_m3: "El volumen declarado debe ser mayor a 0.",
  prop_req_err: "No se pudo enviar la solicitud — sin conexión.",
  prop_empty: "Sin registros aún para esta propiedad.",
  prop_bitacora: "Bitácora Art. 14",
  prop_trips: "Estado de tus viajes",
  prop_print: "Imprimir",
  prop_legend: "Verde = la PTAR confirmó la recepción. Verde con distintivo ámbar = verificado con advertencia. Nada de verde sin confirmación de planta.",
  plant_title: "Planta PTAR",
  plant_sub: "Recepción de lodos: busca por placa o Job ID entre los trabajos abiertos, ingresa los m³ recibidos y el PIN de demostración.",
  plant_gridcut: "Corte eléctrico — tus confirmaciones van «En cola local» y se enviarán al restablecerse.",
  plant_gridcut_s: "Corte eléctrico",
  plant_gridcut_s2: "cola local",
  plant_search: "Buscar placa o Job ID",
  plant_empty: "Sin trabajos abiertos por confirmar.",
  plant_confirmed: "Confirmación registrada.",
  plant_m3: "m³ recibidos", plant_pin: "PIN de 4 dígitos",
  plant_close: "Confirmar", plant_retry_close: "la confirmación quedó en pantalla",
  plant_queued: "en cola local",
  reason_geofence: "Fuera de la geocerca PTAR",
  reason_mismatch: "Desajuste de volumen >15%",
  plant_missing: "Falta el volumen recibido o el PIN de recepción.",
  sim_title: "Simulador WhatsApp",
  sim_send: "Enviar simulado",
  sim_reply: "Respuesta:",
  sim_err: "No se pudo contactar al simulador.",
  wa_aria: "Tarjeta QR de WhatsApp",
  wa_cta: "Abrir WhatsApp Sandbox",
  wa_step1: "Envía el mensaje preparado (join)",
  wa_step2_prefix: "Escribe",
  wa_note: "La fila nueva aparece en este tablero en segundos. Sin respuesta de texto — el tablero es el recibo.",
  wa_placeholder: "QR se genera al abrir la app",
} as const;
export type Key = keyof typeof ES;

const EN: Record<Key, string> = {
  brand: "Clean Haul",
  nav_aria: "Switch role",
  nav_board: "Board", nav_property: "Property", nav_driver: "Driver", nav_plant: "Plant",
  nav_site: "Project site",
  loading: "Loading…",
  board_title: "Live board",
  board_sub: "Chain of custody for septic sludge",
  board_note: "A job only turns Verified when the plant confirms receipt.",
  board_empty: "No jobs yet — use «Reset sample» on the demo bar.",
  board_table_aria: "Job board",
  conn_lost: "Offline — couldn't load. Retrying…",
  conn_lost_stale: "Offline — showing the last received data. Retrying…",
  board_live: "Live judge jobs (copies):",
  unknown: "Unknown",
  th_job: "Job ID", th_property: "Property", th_hauler: "Hauler",
  th_plate: "Plate", th_declared: "declared m³", th_received: "received m³",
  th_ptar: "PTAR", th_state: "State", th_confirm: "Confirm",
  badge_driver_offline: "Driver phone offline",
  badge_self_attested: "Same operator — not independently verified",
  badge_whatsapp_no_pin: "Closed via WhatsApp — PIN not presented",
  badge_disputed_recovered: "Dispute recovered",
  stale_warning: "No plant arrival (>12h): Non-compliant",
  stale_short: "No plant arrival (>12h)",
  just_changed: "just changed",
  dbg_title: "Demo bar",
  dbg_samples: "Sample scenarios",
  dbg_mint_aria: "mint copy",
  dbg_s1: "1 Happy path", dbg_s2: "2 Dead phone", dbg_s3: "3 Missing volume",
  dbg_s4: "4 Out of zone (12.4 km)", dbg_s5: "5 Grid cut", dbg_s6: "6 Same operator",
  dbg_stale: "13h age", dbg_reset: "Reset sample", dbg_reset_done: "Sample restored",
  dbg_offline: "Simulate offline", dbg_fail: "Force save failure",
  dbg_gps: "Far GPS (12.4 km)",
  dbg_note: "Demo mode — each click mints a fresh copy. Radius center:",
  drv_title: "Driver",
  drv_loading: "loading…",
  drv_not_found: "job not found",
  drv_load_err: "offline while loading job",
  drv_open_hint: "Open a dispatch link with",
  drv_open_hint2: "or type a Job ID below.",
  drv_dispatch: "Dispatch", drv_open: "Open",
  drv_queued: "in local queue — will send on reconnect",
  drv_m3: "declared m³ at pickup",
  drv_gps_note: "Demo location (Tamarindo). Device GPS is optional, display-only — it never decides a job's state.",
  drv_pickup: "Picked up", drv_arrival: "Arrival at plant", drv_gps_btn: "Device GPS (optional)",
  drv_telemetry: "Visible telemetry (display only):",
  drv_missing: "Missing job — open a dispatch link.",
  drv_no_gps: "This device has no GPS.",
  drv_gps_fail: "Could not read device GPS.",
  drv_sent: "Sent.", drv_queued_note: "In local queue — will send on reconnect.",
  save_not_saved: "Not saved:", save_preserved: "Your draft is preserved on screen.",
  save_retry: "Retry",
  save_retry_aria: "Retry save",
  drv_retry_draft: "your draft stayed on screen",
  prop_title: "Property",
  prop_sub: "Your pickup status and compliance log (Decreto 39316-S, Art. 14).",
  prop_note: "A hauler's word only counts once the plant confirms receipt.",
  prop_request: "Request pickup",
  prop_select_prop: "Property", prop_select_hauler: "Hauler", prop_select_ptar: "Receiving plant",
  prop_m3: "declared m³ (optional)",
  prop_submit: "Request",
  prop_bad_m3: "Declared volume must be greater than 0.",
  prop_req_err: "Could not send request — offline.",
  prop_empty: "No records yet for this property.",
  prop_bitacora: "Art. 14 log",
  prop_trips: "Your trips, live",
  prop_print: "Print",
  prop_legend: "Green = the plant confirmed receipt. Green with amber badge = verified with a warning. No green without plant confirmation.",
  plant_title: "Plant",
  plant_sub: "Sludge reception: search open jobs by plate or Job ID, enter received m³ and the demo PIN.",
  plant_gridcut: "Grid cut — your confirmations go to the «local queue» and send when power returns.",
  plant_gridcut_s: "Grid cut",
  plant_gridcut_s2: "local queue",
  plant_search: "Search plate or Job ID",
  plant_empty: "No open jobs awaiting confirmation.",
  plant_confirmed: "Confirmation recorded.",
  plant_m3: "received m³", plant_pin: "4-digit PIN",
  plant_close: "Confirm", plant_retry_close: "the confirmation stayed on screen",
  plant_queued: "in local queue",
  reason_geofence: "Outside PTAR geofence",
  reason_mismatch: "Volume mismatch >15%",
  plant_missing: "Received volume or reception PIN is missing.",
  sim_title: "WhatsApp simulator",
  sim_send: "Send simulated",
  sim_reply: "Reply:",
  sim_err: "Could not reach the simulator.",
  wa_aria: "WhatsApp QR card",
  wa_cta: "Open WhatsApp Sandbox",
  wa_step1: "Send the pre-filled join message",
  wa_step2_prefix: "Text",
  wa_note: "The new row appears on this board in seconds. No text reply — the board is your receipt.",
  wa_placeholder: "QR renders on app open",
};

const DICT: Record<Lang, Record<Key, string>> = { es: ES, en: EN };

function syncDocLang(next: Lang): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = next;
  }
}

function loadLang(): Lang {
  try {
    const v = window.localStorage.getItem("lang");
    return v === "en" ? "en" : "es";
  } catch { return "es"; }
}

let lang: Lang = loadLang();
syncDocLang(lang);
const subs = new Set<() => void>();

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  syncDocLang(next);
  try { window.localStorage.setItem("lang", next); } catch {   }
  for (const fn of subs) fn();
}

export function useI18n(): { lang: Lang; t: (k: Key) => string } {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = (): void => bump((n) => n + 1);
    subs.add(fn);
    return () => { subs.delete(fn); };
  }, []);
  return { lang, t: (k: Key) => DICT[lang][k] };
}

const FLAG_ES = "🇪🇸";
const FLAG_CA = "🇨🇦";

export function LangToggle(): JSX.Element {
  const { lang } = useI18n();
  const dim = (active: boolean): JSX.CSSProperties =>
    active ? {} : { filter: "grayscale(1)", opacity: 0.4 };
  return (
    <span className="inline" role="group" aria-label="Language / Idioma" style={{ marginLeft: "0.5rem" }}>
      <button
        type="button" onClick={() => setLang("es")} disabled={lang === "es"}
        aria-pressed={lang === "es"} aria-label="Español" title="Español"
        style={{ padding: "0 0.25rem" }}
      >
        <span style={dim(lang === "es")}>{FLAG_ES}</span>
      </button>
      <button
        type="button" onClick={() => setLang("en")} disabled={lang === "en"}
        aria-pressed={lang === "en"} aria-label="English" title="English"
        style={{ padding: "0 0.25rem" }}
      >
        <span style={dim(lang === "en")}>{FLAG_CA}</span>
      </button>
    </span>
  );
}
