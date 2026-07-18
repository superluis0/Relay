import type { NurseFixture, PatientLive } from "@relay/shared";

import { BedCard } from "./BedCard";
import { NurseRoster } from "./NurseRoster";

interface UnitBoardProps {
  patients: PatientLive[];
  nurses: NurseFixture[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function UnitBoard({ patients, nurses, selectedId, onSelect }: UnitBoardProps) {
  const sorted = [...patients].sort((a, b) => a.bed.localeCompare(b.bed));

  return (
    <aside className="col-panel overflow-y-auto">
      <div className="panel-section">
        <h2 className="section-title">Unit board</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {sorted.map((p) => (
            <BedCard
              key={p.id}
              patient={p}
              nurses={nurses}
              selected={p.id === selectedId}
              onSelect={() => onSelect(p.id)}
            />
          ))}
        </div>
      </div>
      <NurseRoster nurses={nurses} patients={patients} />
    </aside>
  );
}
