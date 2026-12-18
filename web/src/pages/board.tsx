
import type { JSX } from "preact";
import { pollView, usePolling } from "../hooks/usePolling";
import { fetchBoard } from "../lib/api";
import { StateBadges, BadgeChip, useJustChanged } from "../components/StateBadge";
import { DebugBar } from "../components/DebugBar";
import { WhatsAppQRCard } from "../components/WhatsAppQRCard";
import type { BoardJob } from "../lib/board";
import { TOWN, CANTON } from "../config/locality";
import { useI18n } from "../lib/i18n";

function JobCard({ j, fresh }: { j: BoardJob; fresh: boolean }): JSX.Element {
  const { t } = useI18n();
  return (
    <div className={"jobcard" + (fresh ? " row-changed" : "")}>
      <div className="inline" style={{ justifyContent: "space-between", width: "100%" }}>
        <strong>{j.property_name}</strong>
        <StateBadges state={j.state} badges={[]} flash={false} reason={j.dispute_reason} />
      </div>
      <p className="muted" style={{ margin: "0.15rem 0" }}>
        <small>#{j.job_id} · {j.hauler_name} · {t("th_plate")}: {j.plate}</small>
      </p>
      <p style={{ margin: "0.15rem 0" }}>
        <small className="muted">{t("th_ptar")}: {j.ptar_name}</small>
      </p>
      <p className="inline" style={{ margin: 0 }}>
        {j.declared_m3 === null ? <span className="badge badge-note badge-compact">{t("unknown")} m³</span> :
          <span>{j.declared_m3.toFixed(1)} m³</span>}
        <span>→ {j.received_m3 === null ? "—" : `${j.received_m3.toFixed(1)} m³`}</span>
        {j.badges.map((b) => <BadgeChip key={b} badge={b} />)}
        {j.stale_warning ? <span className="badge badge-warn badge-compact">{t("stale_short")}</span> : null}
        {fresh ? <span className="just-changed">{t("just_changed")}</span> : null}
      </p>
    </div>
  );
}

function BoardTable({ jobs, fresh }: { jobs: BoardJob[]; fresh: Set<string> }): JSX.Element {
  const { t } = useI18n();
  if (jobs.length === 0) {
    return <p className="badge badge-note">{t("board_empty")}</p>;
  }
  return (
    <>
      <div className="overflow-x-auto hidden lg:block">
        <table aria-label={t("board_table_aria")}>
          <thead>
            <tr>
              <th scope="col">{t("th_job")}</th>
              <th scope="col">{t("th_property")}</th>
              <th scope="col">{t("th_hauler")}</th>
              <th scope="col">{t("th_plate")}</th>
              <th scope="col">{t("th_declared")}</th>
              <th scope="col">{t("th_received")}</th>
              <th scope="col">{t("th_ptar")}</th>
              <th scope="col">{t("th_state")}</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.job_id} className={fresh.has(j.job_id) ? "row-changed" : undefined}>
                <td>{j.job_id}</td>
                <td>{j.property_name}</td>
                <td>{j.hauler_name}</td>
                <td>{j.plate}</td>
                <td>{j.declared_m3 === null ? t("unknown") : j.declared_m3.toFixed(1)}</td>
                <td>{j.received_m3 === null ? "—" : j.received_m3.toFixed(1)}</td>
                <td>{j.ptar_name}</td>
                <td><StateBadges state={j.state} badges={j.badges} stale={j.stale_warning} flash={fresh.has(j.job_id)} reason={j.dispute_reason} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lg:hidden stack" aria-label={t("board_table_aria")}>
        {jobs.map((j) => (
          <JobCard key={j.job_id} j={j} fresh={fresh.has(j.job_id)} />
        ))}
      </div>
    </>
  );
}

export function BoardPage(): JSX.Element {
  const { data, error, refresh } = usePolling(fetchBoard, 5000);
  const view = pollView(data, error);
  const jobs = data ?? [];
  const canonical = jobs.filter((j) => j.job_id.startsWith("H"));
  const live = jobs.filter((j) => j.job_id.startsWith("J"));
  const fresh = useJustChanged(jobs);
  const { t } = useI18n();

  return (
    <>
      <h1 className="text-2xl sm:text-4xl">{t("board_title")}</h1>
      <p>
        {t("board_sub")} — {TOWN}, {CANTON}. <small>{t("board_note")}</small>
      </p>
      <div className="inline" style={{ marginBottom: "0.75rem" }}>
        <details className="tool">
          <summary>WhatsApp Sandbox</summary>
          <WhatsAppQRCard />
        </details>
        <DebugBar onDone={refresh} />
      </div>
      {/* a dead fetch is not an empty board: only show the empty-state when
          the API actually answered */}
      {view.state === "down_never" ? (
        <p className="badge badge-warn" role="alert">{t("conn_lost")}</p>
      ) : data === null ? (
        <p className="muted" role="status">{t("loading")}</p>
      ) : (
        <BoardTable jobs={canonical} fresh={fresh} />
      )}
      {live.length > 0 ? (
        <p className="jlist">
          {t("board_live")} {live.map((j) => j.job_id).join(", ")}
        </p>
      ) : null}
      {view.state === "down_stale" ? <p className="badge badge-warn" role="alert">{t("conn_lost_stale")}</p> : null}
    </>
  );
}
