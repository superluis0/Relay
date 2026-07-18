import type { KeyboardEvent } from "react";
import type { NurseFixture, PatientLive, Proposal } from "@relay/shared";

import { nurseName } from "../lib/format";
import { AcuityChip, EwsBadge, ProvenanceChip, StatusAccent } from "./Chips";
import { Sparkline } from "./Sparkline";

interface BedCardProps {
  patient: PatientLive;
  nurses: NurseFixture[];
  proposals: Proposal[];
  selected: boolean;
  onSelect: () => void;
  onOpenProposal?: (id: string) => void;
}

export function BedCard({
  patient,
  nurses,
  proposals,
  selected,
  onSelect,
  onOpenProposal,
}: BedCardProps) {
  const spo2 = patient.recentVitals.map((v) => v.spo2);
  const hr = patient.recentVitals.map((v) => v.hr);

  const pendingActions = proposals.filter(
    (p) =>
      p.patientId === patient.id &&
      p.status === "pending" &&
      p.tier >= 2,
  );
  const actionCount = pendingActions.length;
  const primaryActionId = pendingActions[0]?.id;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={`bed-card ${selected ? "bed-card-selected" : ""} status-accent-${patient.status}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusAccent status={patient.status} />
          <span className="font-semibold tabular-nums text-zinc-100">{patient.bed}</span>
          <span className="truncate text-sm text-zinc-200">{patient.name}</span>
        </div>
        <EwsBadge ews={patient.ews} trend={patient.ewsTrend} />
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="tabular-nums">
          {patient.age}
          {patient.sex === "female" ? "F" : "M"}
        </span>
        <AcuityChip acuity={patient.acuity} />
        <span className="truncate">{nurseName(nurses, patient.nurseId)}</span>
        {actionCount > 0 && primaryActionId && (
          <button
            type="button"
            className="chip chip-actions"
            aria-label={`${actionCount} pending action${actionCount === 1 ? "" : "s"} — open in queue`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenProposal?.(primaryActionId);
            }}
          >
            {actionCount} action{actionCount === 1 ? "" : "s"}
          </button>
        )}
      </div>

      <div className="mt-2 flex items-end justify-between gap-2">
        <Sparkline
          width={110}
          height={30}
          series={[
            { values: spo2, stroke: "var(--spark-spo2)", strokeWidth: 1.4 },
            { values: hr, stroke: "var(--spark-hr)", opacity: 0.45, strokeWidth: 1 },
          ]}
        />
        <ProvenanceChip provenance={patient.admitReason.provenance} />
      </div>
    </div>
  );
}
