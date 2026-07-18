import type { Commitment, Proposal } from "@relay/shared";
import { ArrowRight, ExternalLink } from "lucide-react";

import { OwnerChip, StatusPill } from "./Chips";

interface CommitmentChainProps {
  commitments: Commitment[];
  proposals: Proposal[];
  onOpenProposal?: (id: string) => void;
}

function escalatedProposal(commitments: Commitment[], proposals: Proposal[], c: Commitment): Proposal | undefined {
  if (c.status !== "escalated") return undefined;
  return proposals.find(
    (p) =>
      p.patientId === c.patientId &&
      (p.status === "pending" || p.status === "blocked") &&
      p.evidence.some((e) => e.kind === "commitment" && e.ref.includes(c.id)),
  );
}

export function CommitmentChain({
  commitments,
  proposals,
  onOpenProposal,
}: CommitmentChainProps) {
  if (commitments.length === 0) {
    return (
      <p className="text-xs text-zinc-500">No commitments tracked for this patient.</p>
    );
  }

  return (
    <ol className="commitment-chain">
      {commitments.map((c, index) => {
        const linked = escalatedProposal(commitments, proposals, c);
        return (
          <li key={c.id} className="commitment-link">
            <div className="commitment-quote-block">
              <span className="speaker-label">{c.speaker}</span>
              <blockquote className="commitment-quote">
                <span className="quote-mark" aria-hidden>
                  “
                </span>
                {c.quote}
                <span className="quote-mark" aria-hidden>
                  ”
                </span>
              </blockquote>
            </div>

            <div className="commitment-arrow" aria-hidden>
              <ArrowRight size={14} className="text-zinc-500" />
            </div>

            <div
              className={`commitment-card ${c.status === "overdue" ? "commitment-overdue" : ""} ${c.status === "escalated" ? "commitment-escalated" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill status={c.status} />
                <OwnerChip owner={c.owner} />
                {c.schedule && (
                  <span className="text-[10px] tabular-nums text-zinc-500">{c.schedule}</span>
                )}
              </div>
              <p className="mt-1.5 text-sm leading-snug text-zinc-200">{c.description}</p>
              {c.trigger && (
                <p className="mt-1 text-[11px] text-zinc-500">
                  Trigger: {c.trigger}
                </p>
              )}
              {linked && (
                <button
                  type="button"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] text-red-300/90 hover:text-red-200"
                  onClick={() => onOpenProposal?.(linked.id)}
                >
                  <ExternalLink size={11} />
                  Linked proposal: {linked.title}
                </button>
              )}
              <span className="sr-only">
                Commitment {index + 1} of {commitments.length}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
