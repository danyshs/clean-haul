
import { appendEvent, type EventStore } from "./events";
import { evaluate, type EvalResult, type FsmConfig, type JobRow } from "./fsm";
import { defaultFsmConfig, nextJobCode } from "../config/sampleData";
import { helpReply, parseCommand, solicitReply } from "./parser";

export interface RequisitionStore extends EventStore {
  getJobs(): Promise<JobRow[]>;
  insertJob(job: JobRow): Promise<void>;
}

export type CommandOutcome =
  | { reply: string; wrote: boolean; job_id: string | null };

export function executeCommand(
  raw: string,
  store: RequisitionStore,
  nowMs: number,
  cfg: FsmConfig = defaultFsmConfig(),
): Promise<CommandOutcome> {
  return runParsed(parseCommand(raw), store, nowMs, cfg);
}

async function runParsed(
  parsed: ReturnType<typeof parseCommand>,
  store: RequisitionStore,
  nowMs: number,
  cfg: FsmConfig,
): Promise<CommandOutcome> {
  if (parsed.kind === "help") {
    return { reply: helpReply(), wrote: false, job_id: null };
  }
  if (parsed.kind === "error") {
    return { reply: parsed.message, wrote: false, job_id: null };
  }

  if (parsed.kind === "estado") {
    const { result } = await currentEval(parsed.job_id, store, nowMs, cfg);
    if (result === null) return { reply: "Trabajo no encontrado.", wrote: false, job_id: null };
    const badges = result.badges.join(", ");
    const suffix = badges.length > 0 ? ` (${badges})` : "";
    return { reply: `${parsed.job_id}: ${result.state}${suffix}`, wrote: false, job_id: parsed.job_id };
  }

  if (parsed.kind === "ok") {
    const job = await store.getJob(parsed.job_id);
    if (job === null) return { reply: "Trabajo no encontrado.", wrote: false, job_id: null };
    await appendEvent(store, {
      job_id: parsed.job_id,
      event_type: "plant_ack",
      payload: { m3: parsed.m3, source: "whatsapp_sandbox" },
      client_nonce: crypto.randomUUID(),
      client_ts: nowMs,
    }, nowMs, cfg);
    return {
      reply: `Confirmado ${parsed.job_id}. Recibido ${parsed.m3} m³.`,
      wrote: true,
      job_id: parsed.job_id,
    };
  }

  const source = await store.getJob(parsed.clone_from);
  if (source === null) {
    return { reply: "Trabajo no encontrado.", wrote: false, job_id: null };
  }
  const taken = (await store.getJobs()).map((j) => j.job_id);
  const job: JobRow = { ...source, job_id: nextJobCode(taken), created_at: nowMs };
  await store.insertJob(job);
  return { reply: solicitReply(job.job_id), wrote: true, job_id: job.job_id };
}

async function currentEval(
  jobId: string,
  store: RequisitionStore,
  nowMs: number,
  cfg: FsmConfig,
): Promise<{ job: JobRow; result: EvalResult } | { job: null; result: null }> {
  const job = await store.getJob(jobId);
  if (job === null) return { job: null, result: null };
  const events = await store.listEvents(jobId);
  return { job, result: evaluate(job, events, nowMs, cfg) };
}
