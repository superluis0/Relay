import type { NurseFixture, PatientLive } from "@relay/shared";

import { nurseName } from "../lib/format";
import { AcuityChip, EwsBadge, ProvenanceChip, StatusAccent } from "./Chips";
import { Sparkline } from "./Sparkline";

interface BedCardProps {
  patient: PatientLive;
  nurses: NurseFixture[];
  selected: boolean;
  onSelect: () => void;
}

export function BedCard({ patient, nurses, selected, onSelect }: BedCardProps) {
  const spo2 = patient.recentVitals.map((v) => v.spo2);
  const hr = patient.recentVitals.map((v) => v.hr);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`bed-card text-left ${selected ? "bed-card-selected" : ""} status-accent-${patient.status}`}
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
    </button>
  );
}
