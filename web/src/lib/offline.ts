
import type { EventPayload, EventType } from "./fsm";

const DB_NAME = "cleanhauler";
const STORE = "outbox";
const MAX_QUEUED = 500;

export interface QueuedEvent {
  idempotency_key: string;
  job_id: string;
  event_type: EventType;
  payload: EventPayload;
  client_nonce: string;
  client_ts: number;
  queued_at: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {

      req.result.createObjectStore(STORE, { keyPath: "idempotency_key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"));
  });
}

function tx(db: IDBDatabase): IDBObjectStore {
  return db.transaction(STORE, "readwrite").objectStore(STORE);
}

function wrap<T>(op: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    op.onsuccess = () => resolve(op.result);
    op.onerror = () => reject(op.error ?? new Error("indexedDB op failed"));
  });
}

export async function enqueue(ev: QueuedEvent): Promise<void> {
  const db = await openDb();
  const count = await wrap<number>(tx(db).count());
  if (count >= MAX_QUEUED) {
    db.close();
    throw new Error("cola local llena");
  }
  await wrap(tx(db).put(ev));
  db.close();
}

export async function listQueued(): Promise<QueuedEvent[]> {
  const db = await openDb();
  const all = await wrap<QueuedEvent[]>(tx(db).getAll());
  db.close();
  return all.sort((a, b) => a.queued_at - b.queued_at);
}

async function dequeue(key: string): Promise<void> {
  const db = await openDb();
  await wrap(tx(db).delete(key));
  db.close();
}

export async function flushQueue(
  send: (ev: QueuedEvent) => Promise<void>,
): Promise<number> {
  const queued = await listQueued();
  let sent = 0;
  for (const ev of queued) {
    await send(ev);
    await dequeue(ev.idempotency_key);
    sent += 1;
  }
  return sent;
}

export async function queueCount(): Promise<number> {
  const db = await openDb();
  const n = await wrap<number>(tx(db).count());
  db.close();
  return n;
}
