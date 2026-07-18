import { useMemo, useRef, useState } from "react";
import type { AgentId, Commitment, DecisionRecord, Proposal } from "@relay/shared";
import { X } from "lucide-react";

import { agentMeta } from "../lib/agents";
import type { DecisionPatientRef } from "../lib/decisions";
import { useDialogA11y } from "../lib/useDialogA11y";
import { StatusPill } from "./Chips";
import { DecisionRow } from "./DecisionRow";

interface AgentDetailProps {
  /** Which agent's detail is open; null means the dialog is closed. */
  agent: AgentId | null;
  decisions: DecisionRecord[];
  proposals: Proposal[];
  /** Full patient roster — resolves patient context chips in expanded decision rows. */
  patients?: DecisionPatientRef[];
  commitments?: Commitment[];
  onClose: () => void;
  /** Jumps to the proposal in the Action queue; the dialog closes itself first. */
  onOpenProposal: (id: string) => void;
  /** Selects a patient in the focus column. No-op when not wired by the caller. */
  onSelectPatient?: (id: string) => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900/50 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-zinc-600">{label}</div>
      <div className="tabular-nums text-sm font-medium text-zinc-100">{value}</div>
    </div>
  );
}

export function AgentDetail({
  agent,
  decisions,
  proposals,
  patients = [],
  commitments = [],
  onClose,
  onOpenProposal,
  onSelectPatient,
}: AgentDetailProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [openDecisionId, setOpenDecisionId] = useState<string | null>(null);
  const open = agent !== null;
  useDialogA11y(open, onClose, panelRef);

  const agentDecisions = useMemo(
    () => (agent ? decisions.filter((d) => d.agent === agent).sort((a, b) => b.seq - a.seq) : []),
    [decisions, agent],
  );

  const agentProposals = useMemo(
    () =>
      agent
        ? proposals
            .filter((p) => p.agent === agent)
            .sort((a, b) => b.createdSeq - a.createdSeq)
        : [],
    [proposals, agent],
  );

  if (!open || !agent) return null;

  const meta = agentMeta(agent);
  const Icon = meta.Icon;
  const stats = {
    decisions: agentDecisions.length,
    proposals: agentProposals.length,
    approved: agentProposals.filter((p) => p.status === "approved").length,
    blocked: agentProposals.filter((p) => p.status === "blocked").length,
  };

  // Every proposal jump — whether from the "Proposals authored" list or a
  // decision row's linked proposal — closes this dialog so the highlighted
  // card in the queue is actually visible.
  const jumpToProposal = (id: string) => {
    onOpenProposal(id);
    onClose();
  };

  return (
    <div className="modal-backdrop print:hidden" role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`${meta.label} activity`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-panel-header flex items-start justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className="agent-glyph agent-glyph-lg"
              style={{ color: meta.accent, background: meta.accentSoft }}
            >
              <Icon size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-zinc-50">{meta.label}</h2>
              <p className="text-[11px] text-zinc-500">{meta.charter}</p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="modal-panel-body overflow-y-auto px-4 py-3 space-y-4">
          <section>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <Stat label="Decisions" value={String(stats.decisions)} />
              <Stat label="Proposals raised" value={String(stats.proposals)} />
              <Stat label="Approved" value={String(stats.approved)} />
              <Stat label="Blocked" value={String(stats.blocked)} />
            </div>
          </section>

          <section>
            <h3 className="section-title">Activity</h3>
            {agentDecisions.length === 0 ? (
              <p className="text-[11px] text-zinc-500">No activity yet this run.</p>
            ) : (
              <ul className="space-y-1">
                {agentDecisions.map((d) => (
                  <DecisionRow
                    key={d.id}
                    decision={d}
                    open={openDecisionId === d.id}
                    onToggle={() => setOpenDecisionId(openDecisionId === d.id ? null : d.id)}
                    patients={patients}
                    proposals={proposals}
                    commitments={commitments}
                    onSelectPatient={onSelectPatient}
                    onOpenProposal={jumpToProposal}
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="section-title">Proposals authored</h3>
            {agentProposals.length === 0 ? (
              <p className="text-[11px] text-zinc-500">No proposals raised yet this run.</p>
            ) : (
              <ul className="space-y-1.5">
                {agentProposals.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="proposal-link-row"
                      onClick={() => jumpToProposal(p.id)}
                    >
                      <StatusPill status={p.status} />
                      <span className="min-w-0 flex-1 truncate text-left text-xs text-zinc-300">
                        {p.title}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
