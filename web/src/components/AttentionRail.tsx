import { useMemo, useState, type ReactNode } from "react";
import type {
  Commitment,
  DecisionRecord,
  PatientLive,
  Proposal,
  AuditEntry,
} from "@relay/shared";
import { ChevronDown, ChevronRight, Lock } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { formatSimAge, patientLabel } from "../lib/format";
import { AgentActivity } from "./AgentActivity";
import { AuditLog } from "./AuditLog";
import { useArrivalGlow } from "./ProposalCard";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface AttentionRailProps {
  proposals: Proposal[];
  patients: PatientLive[];
  decisions: DecisionRecord[];
  commitments: Commitment[];
  audit: AuditEntry[];
  focalPatient: PatientLive | null;
  simTime: string;
  source: DataSource;
  onFocusProposal: (proposalId: string) => void;
  onSelectPatient?: (id: string) => void;
  onCommandError?: (message: string) => void;
}

/** How many triage cards render fully before the rest collapse. */
const TRIAGE_VISIBLE = 3;

/** Clinical severity of a proposal kind — orders the triage queue. */
function kindSeverity(kind: Proposal["kind"]): number {
  switch (kind) {
    case "escalate-rapid-response":
      return 5;
    case "hold-med-pending-review":
      return 4;
    case "reassign-patient":
    case "rebalance-assignments":
      return 3;
    case "expedite-discharge-review":
      return 2;
    default:
      return 1;
  }
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

/**
 * The triage rail: pending decisions ordered by clinical severity, each card
 * carrying enough to act on — patient, why, strongest evidence, age — with
 * approve/deny in place and click-through for the full record.
 */
export function AttentionRail({
  proposals,
  patients,
  decisions,
  commitments,
  audit,
  focalPatient,
  simTime,
  source,
  onFocusProposal,
  onSelectPatient,
  onCommandError,
}: AttentionRailProps) {
  const [showAll, setShowAll] = useState(false);
  const pending = useMemo(
    () =>
      proposals
        .filter((p) => p.status === "pending" && p.tier >= 2)
        .sort(
          (a, b) =>
            kindSeverity(b.kind) - kindSeverity(a.kind) ||
            b.tier - a.tier ||
            b.createdSeq - a.createdSeq,
        ),
    [proposals],
  );
  const blocked = proposals.filter((p) => p.status === "blocked");
  const decided = proposals
    .filter((p) => ["approved", "denied", "auto-applied", "superseded"].includes(p.status))
    .sort((a, b) => (b.decidedSeq ?? b.createdSeq) - (a.decidedSeq ?? a.createdSeq));

  const pendingIds = useMemo(() => pending.map((p) => p.id), [pending]);
  const glowing = useArrivalGlow(pendingIds);

  const visible = showAll ? pending : pending.slice(0, TRIAGE_VISIBLE);
  const hiddenCount = pending.length - visible.length;

  return (
    <aside className="col-panel overflow-y-auto flex flex-col">
      <section className="panel-section">
        <h2 className="section-title flex items-center gap-2">
          Needs you
          <span className="chip chip-count-accent tabular-nums">{pending.length}</span>
        </h2>
        {pending.length === 0 && (
          <p className="text-[11px] text-zinc-600">No decisions waiting.</p>
        )}
        <div className="space-y-1.5">
          {visible.map((p) => (
            <TriageCard
              key={p.id}
              proposal={p}
              patients={patients}
              simTime={simTime}
              source={source}
              glow={glowing.has(p.id)}
              onFocusProposal={onFocusProposal}
              onCommandError={onCommandError}
            />
          ))}
        </div>
        {hiddenCount > 0 && (
          <button
            type="button"
            className="rail-subtitle rail-disclosure mt-1.5"
            onClick={() => setShowAll(true)}
          >
            <ChevronRight size={12} aria-hidden="true" />+ {hiddenCount} more waiting
          </button>
        )}
        {showAll && pending.length > TRIAGE_VISIBLE && (
          <button
            type="button"
            className="rail-subtitle rail-disclosure mt-1.5"
            onClick={() => setShowAll(false)}
          >
            <ChevronDown size={12} aria-hidden="true" />
            Show top {TRIAGE_VISIBLE}
          </button>
        )}

        {blocked.length > 0 && (
          <div className="mt-3">
            <h3 className="rail-subtitle">Blocked · {blocked.length}</h3>
            <div className="space-y-1">
              {blocked.map((p) => (
                <BlockedRow key={p.id} proposal={p} patients={patients} />
              ))}
            </div>
          </div>
        )}

        {decided.length > 0 && (
          <Disclosure label={`Decided · ${decided.length}`}>
            <div className="space-y-1">
              {decided.map((p) => (
                <div key={p.id} className="proposal-decided">
                  <span className={`status-pill status-pill-${p.status}`}>{p.status}</span>
                  <span className="ml-2 text-xs text-zinc-300">{p.title}</span>
                </div>
              ))}
            </div>
          </Disclosure>
        )}
      </section>

      <AgentActivity
        decisions={decisions}
        patientId={focalPatient?.id ?? null}
        proposals={proposals}
        commitments={commitments}
        patientBed={focalPatient?.bed ?? ""}
        patientName={focalPatient?.name ?? ""}
        patients={patients}
        onOpenProposal={onFocusProposal}
        onSelectPatient={onSelectPatient}
      />

      <section className="panel-section">
        <Disclosure label={`Audit · ${audit.length}`}>
          <AuditLog audit={audit} bare />
        </Disclosure>
      </section>
    </aside>
  );
}

function TriageCard({
  proposal,
  patients,
  simTime,
  source,
  glow,
  onFocusProposal,
  onCommandError,
}: {
  proposal: Proposal;
  patients: PatientLive[];
  simTime: string;
  source: DataSource;
  glow: boolean;
  onFocusProposal: (id: string) => void;
  onCommandError?: (message: string) => void;
}) {
  const [working, setWorking] = useState(false);
  const meta = agentMeta(proposal.agent);
  const Icon = meta.Icon;
  const age = formatSimAge(proposal.createdSimTime, simTime);
  const topEvidence = proposal.evidence[0];

  const act = (kind: "approve" | "deny") => {
    if (working) return;
    setWorking(true);
    const action =
      kind === "approve"
        ? commands.approve(source, proposal.id)
        : commands.deny(source, proposal.id);
    void action
      .catch((err: unknown) => {
        onCommandError?.(
          commandErrorMessage(err, kind === "approve" ? "Approve failed" : "Deny failed"),
        );
      })
      .finally(() => setWorking(false));
  };

  return (
    <div
      className={`triage-card triage-${kindSeverity(proposal.kind) >= 5 ? "critical" : "standard"}${glow ? " proposal-glow" : ""}`}
      role="group"
      aria-label={proposal.title}
    >
      <button
        type="button"
        className="triage-body"
        onClick={() => onFocusProposal(proposal.id)}
        aria-label={`Review in context: ${proposal.title}`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className="agent-glyph shrink-0"
            style={{ color: meta.accent, background: meta.accentSoft }}
          >
            <Icon size={12} />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-100">
            {proposal.title}
          </span>
          <span className="chip chip-tier shrink-0">T{proposal.tier}</span>
        </span>
        <span className="mt-1 block truncate text-[11px] text-zinc-500">
          {proposal.patientId ? patientLabel(patients, proposal.patientId) : meta.label}
          {age && <span className="text-zinc-600"> · {age}</span>}
        </span>
        <span className="triage-why">{proposal.detail}</span>
        {topEvidence && (
          <span className="triage-evidence">
            <span className="chip chip-evidence mr-1">{topEvidence.kind}</span>
            {topEvidence.ref}
          </span>
        )}
      </button>
      <div className="triage-actions">
        <button
          type="button"
          className="btn btn-primary btn-compact"
          disabled={working}
          onClick={() => act("approve")}
        >
          Approve
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-compact"
          disabled={working}
          onClick={() => act("deny")}
        >
          Deny
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-compact"
          onClick={() => onFocusProposal(proposal.id)}
        >
          Review
          <ChevronRight size={11} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function BlockedRow({ proposal, patients }: { proposal: Proposal; patients: PatientLive[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="blocked-row">
      <button
        type="button"
        className="blocked-row-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Lock size={11} className="shrink-0 text-[var(--status-escalated)]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-left text-[11px] text-zinc-300">
          {proposal.title}
          {proposal.patientId && (
            <span className="text-zinc-500"> · {patientLabel(patients, proposal.patientId)}</span>
          )}
        </span>
        {open ? (
          <ChevronDown size={12} className="text-zinc-600" aria-hidden="true" />
        ) : (
          <ChevronRight size={12} className="text-zinc-600" aria-hidden="true" />
        )}
      </button>
      {open && proposal.blockedReason && (
        <p className="proposal-blocked-reason">{proposal.blockedReason}</p>
      )}
    </div>
  );
}

function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        className="rail-subtitle rail-disclosure"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown size={12} aria-hidden="true" />
        ) : (
          <ChevronRight size={12} aria-hidden="true" />
        )}
        {label}
      </button>
      {open && <div className="mt-1.5">{children}</div>}
    </div>
  );
}
