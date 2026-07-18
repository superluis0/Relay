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
import { patientLabel } from "../lib/format";
import { AgentActivity } from "./AgentActivity";
import { AuditLog } from "./AuditLog";
import { useArrivalGlow } from "./ProposalCard";

interface AttentionRailProps {
  proposals: Proposal[];
  patients: PatientLive[];
  decisions: DecisionRecord[];
  commitments: Commitment[];
  audit: AuditEntry[];
  focalPatient: PatientLive | null;
  onFocusProposal: (proposalId: string) => void;
  onSelectPatient?: (id: string) => void;
}

/**
 * The "what needs me" rail: pending decisions as pointers into the focus
 * column, blocked refusals, decided history, the unit activity feed, and the
 * audit trail — in strictly descending order of urgency.
 */
export function AttentionRail({
  proposals,
  patients,
  decisions,
  commitments,
  audit,
  focalPatient,
  onFocusProposal,
  onSelectPatient,
}: AttentionRailProps) {
  const pending = proposals.filter((p) => p.status === "pending" && p.tier >= 2);
  const blocked = proposals.filter((p) => p.status === "blocked");
  const decided = proposals
    .filter((p) => ["approved", "denied", "auto-applied", "superseded"].includes(p.status))
    .sort((a, b) => (b.decidedSeq ?? b.createdSeq) - (a.decidedSeq ?? a.createdSeq));

  const pendingIds = useMemo(() => pending.map((p) => p.id), [pending]);
  const glowing = useArrivalGlow(pendingIds);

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
          {pending.map((p) => {
            const meta = agentMeta(p.agent);
            const Icon = meta.Icon;
            return (
              <button
                key={p.id}
                type="button"
                className={`needs-you-card${glowing.has(p.id) ? " proposal-glow" : ""}`}
                onClick={() => onFocusProposal(p.id)}
                aria-label={`Review: ${p.title}`}
              >
                <span
                  className="agent-glyph shrink-0"
                  style={{ color: meta.accent, background: meta.accentSoft }}
                >
                  <Icon size={12} />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs font-medium text-zinc-100">
                    {p.title}
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500">
                    {p.patientId ? patientLabel(patients, p.patientId) : meta.label} · tier{" "}
                    {p.tier}
                  </span>
                </span>
                <ChevronRight size={13} className="shrink-0 text-zinc-600" aria-hidden="true" />
              </button>
            );
          })}
        </div>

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
