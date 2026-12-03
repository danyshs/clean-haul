
import { useEffect, useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import type { Badge as BadgeKind, DisputeReason, JobState } from "../lib/fsm";
import type { BoardJob } from "../lib/board";
import { STALE_WARNING_LABEL_ES } from "../config/locality";
import { useI18n } from "../lib/i18n";

export function useJustChanged(board: BoardJob[]): Set<string> {
  const prev = useRef<Map<string, string>>(new Map());
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const changed = new Set<string>();

    const seenBefore = prev.current.size > 0;
    for (const j of board) {
      const sig = `${j.state}|${j.badges.join(",")}|${j.stale_warning ? 1 : 0}`;

      if (seenBefore && prev.current.get(j.job_id) !== sig) {
        changed.add(j.job_id);
      }
      prev.current.set(j.job_id, sig);
    }
    if (changed.size === 0) return;
    setFresh(changed);
    const t = setTimeout(() => setFresh(new Set()), 6000);
    return () => clearTimeout(t);
  }, [board]);
  return fresh;
}

const STATE_CLASS: Record<JobState, string> = {
  "Requested": "badge-state-requested",
  "Pendiente de PTAR": "badge-state-pending",
  "Verified": "badge-state-verified",
  "Disputed": "badge-state-disputed",
};

const BADGE_LABEL: Record<BadgeKind, { text: string; cls: string }> = {

  driver_offline: {
    text: "Teléfono del conductor sin conexión",
    cls: "badge-note",
  },
  self_attested: {
    text: "Mismo operador — no verificado independientemente",
    cls: "badge-note",
  },
  whatsapp_no_pin: {
    text: "Cerrado vía WhatsApp — PIN no presentado",
    cls: "badge-note",
  },
  disputed_recovered: {
    text: "Disputa recuperada",
    cls: "badge-note",
  },
};

export function StateBadge({ state }: { state: JobState }): JSX.Element {
  return <span className={`badge ${STATE_CLASS[state]}`}>{state}</span>;
}

export function BadgeChip({ badge }: { badge: BadgeKind }): JSX.Element {
  const b = BADGE_LABEL[badge];
  return <span className={`badge ${b.cls} badge-compact`}>{b.text}</span>;
}

export function StateBadges({
  state,
  badges,
  stale,
  flash,
  reason,
}: {
  state: JobState;
  badges: BadgeKind[];
  stale?: boolean;
  flash?: boolean;
  reason?: DisputeReason | null;
}): JSX.Element {
  const { t } = useI18n();
  return (
    <>
      <StateBadge state={state} />
      {reason && state === "Disputed" ? (
        <span className="badge badge-warn badge-compact">{t(reason === "geofence" ? "reason_geofence" : "reason_mismatch")}</span>
      ) : null}
      {badges.map((b) => (
        <BadgeChip key={b} badge={b} />
      ))}
      {stale ? <span className="badge badge-warn">{STALE_WARNING_LABEL_ES}</span> : null}
      { }
      {flash ? <span className="just-changed">cambió / just changed</span> : null}
    </>
  );
}
