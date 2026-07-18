import { useEffect, useRef, useState } from "react";
import type { PatientLive, Proposal } from "@relay/shared";
import { Lock } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { patientLabel } from "../lib/format";
import { TierBadge } from "./Chips";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

/** How long the one-time arrival glow plays before settling. */
const GLOW_DURATION_MS = 1800;

/**
 * One-time arrival glow for newly seen ids. Fully reverses its side effects on
 * cleanup so it stays correct under StrictMode's mount-cleanup-mount replay.
 */
export function useArrivalGlow(ids: string[]): Set<string> {
  const seenRef = useRef<Set<string>>(new Set());
  const [glowing, setGlowing] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fresh = ids.filter((id) => !seenRef.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => seenRef.current.add(id));
    setGlowing((prev) => new Set([...prev, ...fresh]));
    const timers = fresh.map((id) =>
      window.setTimeout(() => {
        setGlowing((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, GLOW_DURATION_MS),
    );
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      fresh.forEach((id) => seenRef.current.delete(id));
      setGlowing((prev) => {
        if (fresh.every((id) => !prev.has(id))) return prev;
        const next = new Set(prev);
        fresh.forEach((id) => next.delete(id));
        return next;
      });
    };
  }, [ids]);

  return glowing;
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

export function ProposalCard({
  proposal,
  patients,
  source,
  highlight,
  mode,
  glow,
  showPatient = true,
  onCommandError,
}: {
  proposal: Proposal;
  patients: PatientLive[];
  source: DataSource;
  highlight: boolean;
  mode: "pending" | "blocked";
  glow: boolean;
  /** Hide the patient line when the card renders inside that patient's own focus column. */
  showPatient?: boolean;
  onCommandError?: (message: string) => void;
}) {
  const meta = agentMeta(proposal.agent);
  const Icon = meta.Icon;
  const showActions = mode === "pending" && proposal.tier >= 2;
  const loud = mode === "pending" && proposal.tier >= 2;

  const runCommand = (action: () => Promise<unknown>, fallback: string) => {
    void action().catch((err: unknown) => {
      onCommandError?.(commandErrorMessage(err, fallback));
    });
  };

  const cardClass = [
    "proposal-card",
    mode === "blocked" ? "proposal-blocked" : "",
    loud ? "proposal-pending-loud" : "",
    glow ? "proposal-glow" : "",
    highlight ? "proposal-highlight" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article id={`proposal-${proposal.id}`} className={cardClass}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {mode === "blocked" && (
            <Lock size={13} className="shrink-0 text-[var(--status-escalated)]" />
          )}
          <span
            className="agent-glyph"
            style={{ color: meta.accent, background: meta.accentSoft }}
          >
            <Icon size={12} />
          </span>
          <h4 className="text-sm font-medium leading-snug text-zinc-100">{proposal.title}</h4>
        </div>
        <TierBadge tier={proposal.tier} />
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">
        {meta.label}
        {showPatient && proposal.patientId && (
          <> · {patientLabel(patients, proposal.patientId)}</>
        )}
      </p>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{proposal.detail}</p>

      {mode === "blocked" && proposal.blockedReason && (
        <p className="proposal-blocked-reason">{proposal.blockedReason}</p>
      )}

      <ul className="mt-2 space-y-0.5">
        {proposal.evidence.map((e, i) => (
          <li key={i} className="text-[11px] text-zinc-500">
            <span className="chip chip-evidence mr-1">{e.kind}</span>
            {e.ref}
          </li>
        ))}
      </ul>

      <p className="mt-2 text-[11px] text-zinc-400">
        <span className="text-zinc-600">Impact · </span>
        {proposal.projectedImpact}
      </p>

      {showActions && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              runCommand(() => commands.approve(source, proposal.id), "Approve failed")
            }
          >
            Approve as Charge RN
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => runCommand(() => commands.deny(source, proposal.id), "Deny failed")}
          >
            Deny
          </button>
        </div>
      )}
    </article>
  );
}
