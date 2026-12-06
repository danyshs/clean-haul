
import { DEMO_PIN } from "../config/locality";

export const JOB_ID_RE = /^(H\d{2}|J\d{3})$/;
export const SOLICITAR_DEFAULT_SEED = "H01";

type Token = string;

export type ParsedCommand =
  | { kind: "solicitar"; clone_from: string }
  | { kind: "ok"; m3: number; job_id: string }
  | { kind: "estado"; job_id: string }
  | { kind: "help" }
  | { kind: "error"; reason: "bad_arity" | "bad_job_id" | "bad_m3"; message: string };

export function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim();
}

function tokenize(normalized: string): Token[] {
  return normalized.split(/\s+/).filter((t) => t.length > 0);
}

export function parseCommand(raw: string): ParsedCommand {
  const tokens = tokenize(normalizeText(raw));
  const [cmd, ...rest] = tokens;
  if (cmd === undefined) return { kind: "help" };

  // Short aliases resolve to the canonical command here and nowhere else:
  // downstream branches, errors and defaults are shared verbatim with the
  // formal grammar.
  const canon =
    cmd === "PEDIR" ? "SOLICITAR"
    : cmd === "VER" ? "ESTADO"
    : cmd;

  if (canon === "SOLICITAR") {
    if (rest.length === 0) return { kind: "solicitar", clone_from: SOLICITAR_DEFAULT_SEED };
    const seed = rest[0];
    if (rest.length !== 1 || seed === undefined || !JOB_ID_RE.test(seed)) {
      return { kind: "error", reason: "bad_job_id", message: "Trabajo no válido." };
    }
    return { kind: "solicitar", clone_from: seed };
  }

  if (canon === "OK") {
    if (rest.length !== 2) {
      return { kind: "error", reason: "bad_arity", message: "Formato: OK <m3> <trabajo>" };
    }
    const [m3Text, jobId] = rest as [string, string];
    // es-CR decimal comma arrives in real texts; one separator, either glyph.
    const m3 = Number(m3Text.replace(",", "."));
    if (!/^\d+([.,]\d+)?$/.test(m3Text) || !(m3 > 0)) {
      return { kind: "error", reason: "bad_m3", message: "Volumen no válido." };
    }
    if (jobId === undefined || !JOB_ID_RE.test(jobId)) {
      return { kind: "error", reason: "bad_job_id", message: "Trabajo no válido." };
    }
    return { kind: "ok", m3, job_id: jobId };
  }

  if (canon === "ESTADO") {
    if (rest.length !== 1) {
      return { kind: "error", reason: "bad_arity", message: "Formato: ESTADO <trabajo>" };
    }
    const jobId = rest[0];
    if (jobId === undefined || !JOB_ID_RE.test(jobId)) {
      return { kind: "error", reason: "bad_job_id", message: "Trabajo no válido." };
    }
    return { kind: "estado", job_id: jobId };
  }

  return { kind: "help" };
}

export function solicitReply(jobId: string): string {
  return `Trabajo ${jobId} creado. Para confirmar en planta envía: OK 4.5 ${jobId}`;
}

export function helpReply(): string {
  return "Comandos: PEDIR/SOLICITAR [trabajo] | OK <m3> <trabajo> | VER/ESTADO <trabajo>";
}

export const replyForPinHint = `PIN demo en pantalla: ${DEMO_PIN}`;
