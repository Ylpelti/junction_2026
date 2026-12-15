import { useState } from "react";
import { formatMeasurement } from "../lib/format";
import { displayDate } from "../lib/mappers";
import { ClinicalExplanationCard } from "./ClinicalExplanationCard";
import { type DecisionAction } from "../lib/api";
import { QCancerEstimateCard } from "./FindingsPanel";
import { AnalysisEvidence } from "./AnalysisEvidence";
import type { QueueItem, QueueLevel } from "../lib/types";

const priority: Record<QueueLevel, number> = { urgent: 0, review: 1, normal: 2 };

const STYLE: Record<QueueLevel, { chip: string; chipCls: string }> = {
  urgent: { chip: "Urgent", chipCls: "bg-red-soft text-red-ink" },
  review: { chip: "Review", chipCls: "bg-amber-soft text-amber-dark" },
  normal: { chip: "Routine", chipCls: "bg-chip text-mute" },
};

const CS_ACTIONS: [string, DecisionAction][] = [
  ["FIT order (stool blood test)", "fit_ordered"],
  ["Specialist referral", "referral_made"],
  ["No action", "no_action"],
];

type Props = {
  queue: QueueItem[];
  history?: QueueItem[];
  busy?: string;
  decisions: Record<string, string>;
  onDecide: (key: string, decision: DecisionAction) => void;
  loading?: boolean;
  notice?: string;
  onRefresh?: () => void;
};

/**
 * Why CancerSignal flagged this patient. Everything shown comes from the analysis
 * (rule priority, rule sources, evidence records); the UI does not judge urgency.
 */
function Reasons({ item }: { item: QueueItem }) {
  // Show the rule ID (e.g. "SUO-08") when the rule text starts with one.
  const urgentRules = item.findings.filter((f) => f.priority === "urgent").map((f) => f.rule.match(/^[A-Z]+-\d+/)?.[0] ?? f.rule);
  return (
    <section aria-label={`Reasons for the CancerSignal alert for ${item.name}`} className="rules">
      <h3 className="sr-only">Matched rules</h3>
      {item.level === "urgent" && urgentRules.length > 0 && (
        <p className="m-0 rounded-lg border border-red-line bg-red-soft px-3 py-2 text-[13.5px] leading-[1.45] text-red-ink">
          <strong>Urgent</strong> because {urgentRules.length === 1 ? "this rule is" : "these rules are"} marked urgent in the rulebook:{" "}
          {urgentRules.join(", ")}.
        </p>
      )}
      {item.findings.map((f) => (
        <div key={f.id} className="rule">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-badge-bg px-2 py-0.5 text-[11.5px] font-bold text-badge-fg">{f.id}</span>
            <span className="text-[14px] font-semibold">{f.title}</span>
            <span
              className={`ml-auto rounded-md border px-2 py-0.5 text-[11.5px] font-bold uppercase ${
                f.priority === "urgent" ? "border-red-line bg-red-soft text-red-ink" : "border-line-3 bg-amber-soft text-amber-dark"
              }`}
            >
              {f.priority === "urgent" ? "Urgent" : "Review"}
            </span>
          </div>
          {f.detail && <p className="m-0 text-[13.5px] leading-[1.45] text-mute">{f.detail}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-mute-2">Sources:</span>
            {f.sources.length === 0 && <span className="text-xs text-mute-2">none verifiable</span>}
            {f.sources.map((s) => (
              <span key={s.id} className="rounded-md bg-chip px-[7px] py-0.5 text-xs font-semibold text-mute">
                {s.label}
              </span>
            ))}
          </div>
          <details className="text-xs text-mute-2"><summary className="cursor-pointer">Rule provenance</summary>
            Rule <strong className="text-ink">{f.rule}</strong>
            {f.ruleSrc && ` · ${f.ruleSrc}`}
          </details>
        </div>
      ))}
      {item.missing.length > 0 && (
        <details className="flex flex-col gap-1">
          <summary className="cursor-pointer text-xs text-mute-2">Missing information and technical limitations</summary>
          <ul className="m-0 flex flex-col gap-0.5 pl-4.5">
            {item.missing.map((m, i) => (
              <li key={i} className="text-[13px] text-ink-2">
                {m}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function PhysicianView({ queue, history = [], busy, decisions, onDecide, loading, notice, onRefresh }: Props) {
  const [selected, select] = useState<string>();
  const pending = queue
    .filter(q => !decisions[q.key] && q.status !== "reviewed")
    .sort((a, b) => priority[a.level] - priority[b.level]);
  const reviewed = [...queue.filter(q => decisions[q.key] || q.status === "reviewed"), ...history];
  const current = [...pending, ...reviewed].find(q => q.key === selected) ?? pending[0] ?? reviewed[0];

  function patientList(items: QueueItem[]) {
    return (
      <ol>
        {items.map(q => (
          <li key={q.key}>
            <button type="button" aria-pressed={q.key === current?.key} disabled={!!busy}
              onClick={() => select(q.key)} className="w-full text-left">
              <span className="flex flex-wrap items-center justify-between gap-1">
                <strong className="text-sm">{q.name}</strong>
                <span className="text-xs text-mute">{q.time}</span>
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
                <Priority item={q} /> {q.demo}
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <main className="workspace">
      <nav className="schedule" aria-label="Consultation queue">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold">Consultations</h1>
          {onRefresh && <button className="refresh" disabled={loading || !!busy} onClick={onRefresh}>Refresh</button>}
        </div>
        {loading && <span role="status">Loading the review queue…</span>}
        {!loading && !notice && !pending.length && <p className="px-2 text-sm">No pending review requests.</p>}
        {pending.length > 0 && <>
          <h2 className="group-label">Waiting · {pending.length}</h2>
          {patientList(pending)}
        </>}
        {reviewed.length > 0 && <>
          <h2 className="group-label">Reviewed · {reviewed.length}</h2>
          {patientList(reviewed)}
        </>}
      </nav>
      <div className="chart">
        {notice && <div role="alert" className="rounded-xl bg-red-soft p-4 text-sm text-red-ink">{notice}</div>}
        {current && <CaseReview key={current.key} q={current} decision={decisions[current.key]}
          busy={busy} loading={loading} onDecide={(key, action) => {
            select(key);
            onDecide(key, action);
          }} />}
      </div>
    </main>
  );
}

function Priority({ item }: { item: QueueItem }) {
  const style = STYLE[item.level];
  return <span className={`rounded-md px-2 py-1 text-xs font-semibold ${style.chipCls}`}>{style.chip}</span>;
}

function CaseReview({ q, decision, busy, loading, onDecide }: Pick<Props, "busy" | "loading" | "onDecide"> & {
  q: QueueItem;
  decision?: string;
}) {
  const [reviewing, setReviewing] = useState(false);
  const observations = q.observations ?? q.analysis?.sourceObservations ?? [];
  // Match recorded test codes/status only. Never infer a need to repeat a test.
  const isFit = (code: string | null) => ["SYNTHETIC-FIT", "F-HB-FIT", "FIT"].includes((code ?? "").toUpperCase());
  const completed = observations.filter(o => o.status === "completed" && (o.observation_type === "investigation" || (o.observation_type === "laboratory" && isFit(o.code))));
  const completedFit = completed.some(o => isFit(o.code));
  const actions = q.cs ? CS_ACTIONS : ([["Acknowledge", "acknowledged"]] as [string, DecisionAction][]);
  return (
    <>
      <header className="identity">
        <span aria-hidden="true" className="avatar">{q.name.split(" ").slice(0, 2).map(part => part[0]).join("")}</span>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{q.name}</h2>
          <span className="text-sm text-mute">{q.demo}</span>
        </div>
        <Priority item={q} />
        {!decision && q.status !== "reviewed" && (
          <button type="button" className="review-button" aria-expanded={reviewing}
            aria-controls="review-actions" disabled={!!busy || loading}
            onClick={() => setReviewing(!reviewing)}>
            {reviewing ? "Close review" : "Review patient"}
          </button>
        )}
        <div className="visit"><span>Received {q.time}</span>{q.from}</div>
      </header>
      {decision ? (
        <p role="status" className="note-clear"><strong>Decision recorded</strong> · {decision}</p>
      ) : q.status === "reviewed" ? (
        <p>Reviewed · saved decision unavailable</p>
      ) : (
        <section hidden={!reviewing} id="review-actions" className="decision-actions">
          <h3>Record decision</h3>
          <div className="flex flex-wrap gap-2">
            {actions.map(([label, result]) => (
              <button key={result} type="button" onClick={() => onDecide(q.key, result)}
                disabled={!!busy || loading}
                className="min-h-11 cursor-pointer rounded-lg border border-field bg-white px-4 text-sm font-semibold">
                {busy === q.key ? "Saving decision…" : result === "fit_ordered" && completedFit ? "Repeat FIT" : label}
              </button>
            ))}
          </div>
        </section>
      )}
      <section aria-label="Clinical summary" lang="en" className="case-summary">
        <h3>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1" fill="white"/>
            <path d="M8 11h8m-8 4h6"/>
          </svg>
          Clinical summary
        </h3>
        <p>{q.clinicalExplanation?.summary_en || q.summary || "No saved clinical summary is available."}</p>
        {q.clinicalExplanation?.findings.slice(0, 3).map(f => <p key={f.key}>{f.text_en}</p>)}
      </section>
      {completed.length > 0 && <section aria-label="Completed tests" className="case-summary">
        <h3>Completed tests</h3>
        {completed.map(o => <p key={o.id}>{o.code ?? "Test"} · {formatMeasurement(o.numeric_value, o.unit)} · {displayDate(o.observed_at)}</p>)}
      </section>}
      {q.cs && q.findings.length > 0 && (
        <details className="case-details" open={q.level === "urgent" || q.findings.length === 1}>
          <summary>Alert evidence ({q.findings.length})</summary>
          <Reasons item={q} />
        </details>
      )}
      {q.clinicalExplanation && <ClinicalExplanationCard value={q.clinicalExplanation} triggeredRuleIds={q.analysis?.triggeredRuleIds} showSummary={false} />}
      {q.analysis && <AnalysisEvidence analysis={q.analysis} />}
      {q.analysis?.qcancer && <details className="case-details">
        <summary>QCancer estimate</summary>
        <QCancerEstimateCard estimate={q.analysis.qcancer} />
      </details>}
    </>
  );
}
