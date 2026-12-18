
import { useEffect, useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import type { Badge as BadgeKind, DisputeReason, JobState } from "../lib/fsm";
import type { BoardJob } from "../lib/board";
import { useI18n, type Key } from "../lib/i18n";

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

const BADGE_KEY: Record<BadgeKind, Key> = {
  driver_offline: "badge_driver_offline",
  self_attested: "badge_self_attested",
  whatsapp_no_pin: "badge_whatsapp_no_pin",
  disputed_recovered: "badge_disputed_recovered",
};

export function StateBadge({ state }: { state: JobState }): JSX.Element {
  return <span className={`badge ${STATE_CLASS[state]}`}>{state}</span>;
}

export function BadgeChip({ badge }: { badge: BadgeKind }): JSX.Element {
  const { t } = useI18n();
  return <span className="badge badge-note badge-compact">{t(BADGE_KEY[badge])}</span>;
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
      {stale ? <span className="badge badge-warn">{t("stale_warning")}</span> : null}
      {flash ? <span className="just-changed">{t("just_changed")}</span> : null}
    </>
  );
}
