import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Commitment,
  DecisionRecord,
  Proposal,
} from "@relay/shared";

import { decisionMatchesPatient, type DecisionPatientRef } from "../lib/decisions";
import { DecisionRow } from "./DecisionRow";

type FeedScope = "unit" | "patient";

interface AgentActivityProps {
  decisions: DecisionRecord[];
  /** When set, enables Patient scope filtering for this patient. */
  patientId?: string | null;
  proposals?: Proposal[];
  commitments?: Commitment[];
  patientBed?: string;
  patientName?: string;
  /** Full patient roster — lets expanded rows resolve which patient a decision is about. */
  patients?: DecisionPatientRef[];
  onOpenProposal?: (id: string) => void;
  onSelectPatient?: (id: string) => void;
}

export function AgentActivity({
  decisions,
  patientId = null,
  proposals = [],
  commitments = [],
  patientBed,
  patientName,
  patients = [],
  onOpenProposal,
  onSelectPatient,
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
          {filtered.map((d) => (
            <DecisionRow
              key={d.id}
              decision={d}
              open={openId === d.id}
              flash={flashId === d.id}
              onToggle={() => setOpenId(openId === d.id ? null : d.id)}
              patients={patients}
              proposals={proposals}
              commitments={commitments}
              onOpenProposal={onOpenProposal}
              onSelectPatient={onSelectPatient}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
