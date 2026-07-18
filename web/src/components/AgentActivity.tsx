import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Commitment,
  DecisionRecord,
  Proposal,
} from "@relay/shared";
import { ChevronDown, ChevronRight } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { formatSimShort } from "../lib/format";

type FeedScope = "unit" | "patient";

interface AgentActivityProps {
  decisions: DecisionRecord[];
  /** When set, enables Patient scope filtering for this patient. */
  patientId?: string | null;
  proposals?: Proposal[];
  commitments?: Commitment[];
  patientBed?: string;
  patientName?: string;
}

/** Best-effort patient match without server-side patientId on DecisionRecord. */
export function decisionMatchesPatient(
  d: DecisionRecord,
  patientId: string,
  opts: {
    proposals?: Proposal[];
    commitments?: Commitment[];
    bed?: string;
    name?: string;
  } = {},
): boolean {
  if (d.rule.includes(patientId)) return true;
  if (opts.bed && d.summary.includes(opts.bed)) return true;
  if (opts.name && d.summary.includes(opts.name)) return true;

  if (d.proposalId && opts.proposals) {
    const proposal = opts.proposals.find((p) => p.id === d.proposalId);
    if (proposal?.patientId === patientId) return true;
  }

  if (opts.commitments) {
    const patientCommitmentIds = new Set(
      opts.commitments
        .filter((c) => c.patientId === patientId)
        .map((c) => c.id),
    );
    for (const e of d.evidence) {
      if (e.ref.includes(patientId)) return true;
      if (opts.bed && e.ref.includes(opts.bed)) return true;
      if (e.kind === "commitment") {
        // ref may be "c-hero-5 evening family update overdue"
        const token = e.ref.split(/\s+/)[0];
        if (token && patientCommitmentIds.has(token)) return true;
        for (const cid of patientCommitmentIds) {
          if (e.ref.includes(cid)) return true;
        }
      }
    }
  } else {
    for (const e of d.evidence) {
      if (e.ref.includes(patientId)) return true;
      if (opts.bed && e.ref.includes(opts.bed)) return true;
    }
  }

  return false;
}

export function AgentActivity({
  decisions,
  patientId = null,
  proposals = [],
  commitments = [],
  patientBed,
  patientName,
}: AgentActivityProps) {
  const [scope, setScope] = useState<FeedScope>("unit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const prevNewestRef = useRef<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const filtered = useMemo(() => {
    const base =
      scope === "patient" && patientId
        ? decisions.filter((d) =>
            decisionMatchesPatient(d, patientId, {
              proposals,
              commitments,
              bed: patientBed,
              name: patientName,
            }),
          )
        : decisions;
    return [...base].sort((a, b) => b.seq - a.seq);
  }, [decisions, scope, patientId, proposals, commitments, patientBed, patientName]);

  // Flash left edge when a newer decision arrives (respect reduced-motion via CSS).
  useEffect(() => {
    const newest = filtered[0]?.id ?? null;
    if (newest && prevNewestRef.current && newest !== prevNewestRef.current) {
      setFlashId(newest);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlashId(null);
        flashTimerRef.current = null;
      }, 900);
    }
    prevNewestRef.current = newest;
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, [filtered]);

  return (
    <section className="panel-section">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title mb-0 flex-1">Unit operations feed</h2>
        <div className="feed-toggle" role="group" aria-label="Feed scope">
          <button
            type="button"
            className={`feed-toggle-chip${scope === "unit" ? " feed-toggle-chip-active" : ""}`}
            aria-pressed={scope === "unit"}
            onClick={() => setScope("unit")}
          >
            Unit
          </button>
          <button
            type="button"
            className={`feed-toggle-chip${scope === "patient" ? " feed-toggle-chip-active" : ""}`}
            aria-pressed={scope === "patient"}
            disabled={!patientId}
            onClick={() => setScope("patient")}
          >
            Patient
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-[11px] text-zinc-500">
          {scope === "patient"
            ? "No decisions for this patient yet"
            : "No agent decisions yet"}
        </p>
      ) : (
        <ul className="space-y-1">
          {filtered.map((d) => {
            const meta = agentMeta(d.agent);
            const Icon = meta.Icon;
            const open = openId === d.id;
            const flash = flashId === d.id;
            return (
              <li
                key={d.id}
                className={`decision-row${flash ? " decision-row-flash" : ""}`}
              >
                <button
                  type="button"
                  className="decision-head"
                  onClick={() => setOpenId(open ? null : d.id)}
                >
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
                    <span className="text-sm text-zinc-200">{d.summary}</span>
                  </span>
                  <span className="tabular-nums text-[11px] text-zinc-500">
                    {formatSimShort(d.simTime)}
                  </span>
                  {open ? (
                    <ChevronDown size={14} className="text-zinc-500" />
                  ) : (
                    <ChevronRight size={14} className="text-zinc-500" />
                  )}
                </button>
                {open && (
                  <div className="decision-body">
                    <p className="text-[11px] text-zinc-400">
                      <span className="text-zinc-500">Rule · </span>
                      <code className="text-zinc-300">{d.rule}</code>
                    </p>
                    <ul className="mt-1.5 space-y-0.5">
                      {d.evidence.map((e, i) => (
                        <li key={i} className="text-[11px] text-zinc-400">
                          <span className="chip chip-evidence mr-1">{e.kind}</span>
                          {e.ref}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
