import { useState, type ReactNode } from "react";
import type { NurseFixture, PatientLive, Proposal } from "@relay/shared";
import { Droplets, Pin } from "lucide-react";

interface FloorRailProps {
  patients: PatientLive[];
  nurses: NurseFixture[];
  proposals: Proposal[];
  focalId: string | null;
  pinnedId: string | null;
  onPin: (id: string) => void;
}

interface TipState {
  content: ReactNode;
  x: number;
  y: number;
}

function trendArrow(trend: PatientLive["ewsTrend"]): string {
  return trend === "rising" ? "↑" : trend === "falling" ? "↓" : "→";
}

/**
 * The unit as geography: compact bed tiles carrying only the glanceable
 * signal (bed, early-warning score, trend, status edge, pending-action dot).
 * Everything else lives in the hover tooltip and the focus column.
 */
export function FloorRail({
  patients,
  nurses,
  proposals,
  focalId,
  pinnedId,
  onPin,
}: FloorRailProps) {
  const [tip, setTip] = useState<TipState | null>(null);
  const sorted = [...patients].sort((a, b) =>
    a.bed.localeCompare(b.bed, undefined, { numeric: true }),
  );

  const showTip = (target: HTMLElement, content: ReactNode) => {
    const rect = target.getBoundingClientRect();
    setTip({ content, x: rect.right + 10, y: rect.top });
  };
  const hideTip = () => setTip(null);

  return (
    <aside className="col-panel floor-rail overflow-y-auto">
      <div className="panel-section">
        <h2 className="section-title">Floor</h2>
        <div className="floor-grid">
          {sorted.map((patient) => {
            const pendingCount = proposals.filter(
              (p) => p.patientId === patient.id && p.status === "pending" && p.tier >= 2,
            ).length;
            const nurse = nurses.find((n) => n.id === patient.nurseId);
            const tileClass = [
              "floor-tile",
              `floor-tile-${patient.status}`,
              patient.id === focalId ? "floor-tile-focal" : "",
            ]
              .filter(Boolean)
              .join(" ");
            const tooltip = (
              <div>
                <p className="floor-tip-title">
                  {patient.bed} · {patient.name}
                </p>
                <p className="floor-tip-line">
                  {patient.age}
                  {patient.sex === "female" ? "F" : "M"} · acuity {patient.acuity} · RN{" "}
                  {nurse?.name ?? "—"}
                </p>
                <p className="floor-tip-line">{patient.admitReason.value}</p>
                <p className="floor-tip-line tabular-nums">
                  SpO2 {patient.currentVitals.spo2}% · HR {patient.currentVitals.hr} · T{" "}
                  {patient.currentVitals.temp}
                </p>
                {pendingCount > 0 && (
                  <p className="floor-tip-line floor-tip-action">
                    {pendingCount} pending approval{pendingCount === 1 ? "" : "s"}
                  </p>
                )}
              </div>
            );
            return (
              <button
                key={patient.id}
                type="button"
                className={tileClass}
                aria-label={`${patient.bed} ${patient.name}, early-warning score ${patient.ews} ${patient.ewsTrend} — focus this patient`}
                onClick={() => onPin(patient.id)}
                onMouseEnter={(e) => showTip(e.currentTarget, tooltip)}
                onMouseLeave={hideTip}
                onFocus={(e) => showTip(e.currentTarget, tooltip)}
                onBlur={hideTip}
              >
                <span className="floor-tile-bed">{patient.bed}</span>
                <span className="floor-tile-ews tabular-nums">
                  {patient.ews}
                  <span className="floor-tile-arrow">{trendArrow(patient.ewsTrend)}</span>
                </span>
                {pendingCount > 0 && <span className="floor-tile-dot" aria-hidden="true" />}
                {patient.id === pinnedId && (
                  <Pin size={9} className="floor-tile-pin" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel-section">
        <h2 className="section-title">Nurses</h2>
        <ul className="space-y-2.5">
          {[...nurses]
            .sort((a, b) =>
              a.role === b.role ? a.name.localeCompare(b.name) : a.role === "charge" ? -1 : 1,
            )
            .map((nurse) => {
              const assigned = patients.filter((p) => p.nurseId === nurse.id);
              const load = assigned.reduce((sum, p) => sum + p.acuity, 0);
              // The hard constraint is patient COUNT against the ratio cap;
              // acuity load is contextual color, not a limit.
              const over = assigned.length > nurse.maxRatio;
              return (
                <li key={nurse.id} className="roster-row">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium text-zinc-100">
                      {nurse.name}
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-zinc-500">
                        {nurse.role}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {nurse.dripCertified && (
                        <span className="chip chip-drip" title="Infusion certified">
                          <Droplets size={10} />
                        </span>
                      )}
                      <span
                        className={`tabular-nums text-xs ${over ? "text-red-400" : "text-zinc-400"}`}
                        title={`${assigned.length} of ${nurse.maxRatio} patients · acuity load ${load}`}
                      >
                        {assigned.length}/{nurse.maxRatio} · Σ{load}
                      </span>
                    </span>
                  </div>
                  <div className="load-bar mt-1.5" aria-hidden>
                    <div
                      className={`load-bar-fill ${over ? "load-over" : ""}`}
                      style={{
                        width: `${Math.min(1, assigned.length / Math.max(1, nurse.maxRatio)) * 100}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {assigned.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`chip chip-bed chip-bed-${p.status}`}
                        title={`${p.name} · acuity ${p.acuity}`}
                        aria-label={`Focus ${p.bed} ${p.name}`}
                        onClick={() => onPin(p.id)}
                      >
                        {p.bed}
                      </button>
                    ))}
                    {assigned.length === 0 && (
                      <span className="text-[10px] text-zinc-600">unassigned</span>
                    )}
                  </div>
                </li>
              );
            })}
        </ul>
      </div>

      {tip && (
        <div className="floor-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          {tip.content}
        </div>
      )}
    </aside>
  );
}
