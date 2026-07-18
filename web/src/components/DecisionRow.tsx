import type { Commitment, DecisionRecord, Proposal } from "@relay/shared";
import { ChevronDown, ChevronRight } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { type DecisionPatientRef, resolveDecisionPatient } from "../lib/decisions";
import { formatSimClock, formatSimShort } from "../lib/format";
import { StatusPill, TierBadge } from "./Chips";

interface DecisionRowProps {
  decision: DecisionRecord;
  open: boolean;
  /** Briefly highlights the row's left edge — used by AgentActivity when a new decision arrives. */
  flash?: boolean;
  onToggle: () => void;
  /** Full patient roster — resolves the patient context chip when the row is expanded. */
  patients?: DecisionPatientRef[];
  proposals?: Proposal[];
  commitments?: Commitment[];
  /** Selects the resolved patient in the focus column. No-op when not wired by the caller. */
  onSelectPatient?: (patientId: string) => void;
  /** Jumps to the linked proposal in the Action queue. No-op when not wired by the caller. */
  onOpenProposal?: (proposalId: string) => void;
}

/**
 * Single expandable decision row: sim time and summary collapsed; the full
 * decision record on toggle — patient context, evidence chain, rule,
 * timestamps, and the proposal (if any) it produced. Shared by AgentActivity
 * (unit feed) and AgentDetail (per-agent activity stream) so both render
 * decisions identically.
 */
export function DecisionRow({
  decision,
  open,
  flash = false,
  onToggle,
  patients = [],
  proposals = [],
  commitments = [],
  onSelectPatient,
  onOpenProposal,
}: DecisionRowProps) {
  const meta = agentMeta(decision.agent);
  const Icon = meta.Icon;
  const patient = resolveDecisionPatient(decision, patients, proposals, commitments);
  const linkedProposal = decision.proposalId
    ? proposals.find((p) => p.id === decision.proposalId)
    : undefined;

  return (
    <li className={`decision-row${flash ? " decision-row-flash" : ""}`}>
      <button type="button" className="decision-head" onClick={onToggle}>
        <span
          className="agent-glyph"
          style={{ color: meta.accent, background: meta.accentSoft }}
        >
          <Icon size={13} />
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span
            className="mr-2 text-[11px] font-medium"
            style={{ color: meta.accent }}
          >
            {meta.label}
          </span>
          <span className="text-sm text-zinc-200">{decision.summary}</span>
        </span>
        <span className="tabular-nums text-[11px] text-zinc-500">
          {formatSimShort(decision.simTime)}
        </span>
        {open ? (
          <ChevronDown size={14} className="text-zinc-500" />
        ) : (
          <ChevronRight size={14} className="text-zinc-500" />
        )}
      </button>
      {open && (
        <div className="decision-body">
          {patient && (
            <button
              type="button"
              className="chip chip-patient-link"
              onClick={() => onSelectPatient?.(patient.id)}
            >
              {patient.bed} {patient.name}
            </button>
          )}

          <ul className="mt-1.5 space-y-0.5">
            {decision.evidence.map((e, i) => (
              <li key={i} className="text-[11px] text-zinc-400">
                <span className="chip chip-evidence mr-1">{e.kind}</span>
                {e.ref}
              </li>
            ))}
          </ul>

          <p className="decision-detail-rule">
            <span className="decision-detail-label">Rule</span>
            <code>{decision.rule}</code>
          </p>

          <p className="decision-detail-meta">
            <span className="tabular-nums">{formatSimClock(decision.simTime)}</span>
            <span className="decision-detail-sep" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums">seq {decision.seq}</span>
          </p>

          {linkedProposal ? (
            <button
              type="button"
              className="proposal-link-row"
              onClick={() => onOpenProposal?.(linkedProposal.id)}
            >
              <TierBadge tier={linkedProposal.tier} />
              <span className="min-w-0 flex-1 truncate text-left text-xs text-zinc-300">
                {linkedProposal.title}
              </span>
              <StatusPill status={linkedProposal.status} />
            </button>
          ) : (
            <p className="decision-no-action">No action required — monitoring continues.</p>
          )}
        </div>
      )}
    </li>
  );
}
