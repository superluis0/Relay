import { type ReactNode, useEffect, useRef, useState } from "react";
import type { PatientLive, Proposal } from "@relay/shared";
import { Lock } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { patientLabel } from "../lib/format";
import { TierBadge } from "./Chips";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface ActionQueueProps {
  proposals: Proposal[];
  patients: PatientLive[];
  source: DataSource;
  highlightId?: string | null;
  onCommandError?: (message: string) => void;
}

/** How long the one-time arrival glow plays before settling into the steady loud style. */
const GLOW_DURATION_MS = 1800;

export function ActionQueue({
  proposals,
  patients,
  source,
  highlightId,
  onCommandError,
}: ActionQueueProps) {
  const pending = proposals.filter((p) => p.status === "pending");
  const blocked = proposals.filter((p) => p.status === "blocked");
  const decided = proposals
    .filter((p) =>
      ["approved", "denied", "auto-applied", "superseded"].includes(p.status),
    )
    .sort((a, b) => (b.decidedSeq ?? b.createdSeq) - (a.decidedSeq ?? a.createdSeq));

  // One-time arrival glow for pending, actionable (tier>=2) proposals — keyed
  // by id so a card glows exactly once, the first time it's seen as pending.
  // The effect fully reverses its own side effects on cleanup (cancels its
  // timers, un-marks its ids as seen, rolls back glowingIds) so it stays
  // correct under React StrictMode's dev-time mount→cleanup→mount replay —
  // without that symmetry the cleanup of a *later* run can cancel an
  // *earlier* run's timer while the "seen" marker survives, permanently
  // stranding the glow on.
  const seenPendingIdsRef = useRef<Set<string>>(new Set());
  const [glowingIds, setGlowingIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const actionablePendingIds = proposals
      .filter((p) => p.status === "pending" && p.tier >= 2)
      .map((p) => p.id);
    const newlyArrived = actionablePendingIds.filter(
      (id) => !seenPendingIdsRef.current.has(id),
    );
    if (newlyArrived.length === 0) return;

    newlyArrived.forEach((id) => seenPendingIdsRef.current.add(id));
    setGlowingIds((prev) => new Set([...prev, ...newlyArrived]));

    const timers = newlyArrived.map((id) =>
      window.setTimeout(() => {
        setGlowingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, GLOW_DURATION_MS),
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      newlyArrived.forEach((id) => seenPendingIdsRef.current.delete(id));
      setGlowingIds((prev) => {
        if (newlyArrived.every((id) => !prev.has(id))) return prev;
        const next = new Set(prev);
        newlyArrived.forEach((id) => next.delete(id));
        return next;
      });
    };
  }, [proposals]);

  return (
    <section className="panel-section">
      <h2 className="section-title">Action queue</h2>

      <Group title="Pending" count={pending.length} countVariant="accent">
        {pending.length === 0 && <Empty>No pending proposals</Empty>}
        {pending.map((p) => (
          <ProposalCard
            key={p.id}
            proposal={p}
            patients={patients}
            source={source}
            highlight={p.id === highlightId}
            mode="pending"
            glow={glowingIds.has(p.id)}
            onCommandError={onCommandError}
          />
        ))}
      </Group>

      <Group title="Blocked" count={blocked.length}>
        {blocked.length === 0 && <Empty>No blocked proposals</Empty>}
        {blocked.map((p) => (
          <ProposalCard
            key={p.id}
            proposal={p}
            patients={patients}
            source={source}
            highlight={p.id === highlightId}
            mode="blocked"
            glow={false}
            onCommandError={onCommandError}
          />
        ))}
      </Group>

      <Group title="Decided" count={decided.length}>
        {decided.length === 0 && <Empty>No decided proposals</Empty>}
        {decided.map((p) => (
          <div key={p.id} className="proposal-decided">
            <span className={`status-pill status-pill-${p.status}`}>{p.status}</span>
            <span className="ml-2 text-xs text-zinc-300">{p.title}</span>
          </div>
        ))}
      </Group>
    </section>
  );
}

function Group({
  title,
  count,
  countVariant = "default",
  children,
}: {
  title: string;
  count: number;
  /** "accent" makes the count read as the loudest badge in the queue — reserved for Pending. */
  countVariant?: "default" | "accent";
  children: ReactNode;
}) {
  return (
    <div className="mb-3">
      <h3 className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {title}
        <span
          className={
            countVariant === "accent"
              ? "chip chip-count-accent tabular-nums"
              : "tabular-nums text-zinc-600"
          }
        >
          {count}
        </span>
      </h3>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-[11px] text-zinc-600">{children}</p>;
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

function ProposalCard({
  proposal,
  patients,
  source,
  highlight,
  mode,
  glow,
  onCommandError,
}: {
  proposal: Proposal;
  patients: PatientLive[];
  source: DataSource;
  highlight: boolean;
  mode: "pending" | "blocked";
  glow: boolean;
  onCommandError?: (message: string) => void;
}) {
  const meta = agentMeta(proposal.agent);
  const Icon = meta.Icon;
  const showActions = mode === "pending" && proposal.tier >= 2;
  // Actionable pending proposals are the loudest element in the queue —
  // cobalt accent edge + tinted surface, distinct from blocked (red) and
  // decided (dimmed).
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
        {proposal.patientId && (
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
              runCommand(
                () => commands.approve(source, proposal.id),
                "Approve failed",
              )
            }
          >
            Approve as Charge RN
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() =>
              runCommand(() => commands.deny(source, proposal.id), "Deny failed")
            }
          >
            Deny
          </button>
        </div>
      )}
    </article>
  );
}
