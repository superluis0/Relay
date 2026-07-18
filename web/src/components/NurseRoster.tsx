import type { NurseFixture, PatientLive } from "@relay/shared";
import { Droplets } from "lucide-react";

interface NurseRosterProps {
  nurses: NurseFixture[];
  patients: PatientLive[];
}

export function NurseRoster({ nurses, patients }: NurseRosterProps) {
  const chargeFirst = [...nurses].sort((a, b) => {
    if (a.role === b.role) return a.name.localeCompare(b.name);
    return a.role === "charge" ? -1 : 1;
  });

  return (
    <section className="panel-section">
      <h2 className="section-title">Nurse roster</h2>
      <ul className="space-y-2">
        {chargeFirst.map((nurse) => {
          const assigned = patients.filter((p) => p.nurseId === nurse.id);
          const load = assigned.reduce((sum, p) => sum + p.acuity, 0);
          const ratio = Math.min(1, load / Math.max(1, nurse.maxRatio));
          const over = load > nurse.maxRatio;
          return (
            <li key={nurse.id} className="roster-row">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-sm font-medium text-zinc-100">{nurse.name}</span>
                  <span className="ml-1.5 text-[10px] uppercase tracking-wide text-zinc-500">
                    {nurse.role}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {nurse.dripCertified && (
                    <span className="chip chip-drip" title="Infusion certified">
                      <Droplets size={10} />
                      drip
                    </span>
                  )}
                  <span
                    className={`tabular-nums text-xs ${over ? "text-red-400" : "text-zinc-400"}`}
                  >
                    {load}/{nurse.maxRatio}
                  </span>
                </div>
              </div>
              <div className="load-bar mt-1.5" aria-hidden>
                <div
                  className={`load-bar-fill ${over ? "load-over" : ""}`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>
              <p className="mt-1 truncate text-[10px] text-zinc-500">
                {assigned.map((p) => p.bed).join(" · ") || "—"}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
