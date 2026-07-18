import type { HuddlePlan, NurseFixture, PatientLive } from "@relay/shared";

import { formatSimClock, formatSimDate } from "../lib/format";
import { RelayMark } from "./Brand";

interface AssignmentSheetProps {
  unitName: string;
  simTime: string;
  nurses: NurseFixture[];
  patients: PatientLive[];
  huddle?: HuddlePlan;
}

/**
 * Printable assignment sheet. Visible only under @media print
 * (and briefly when print preview is open).
 */
export function AssignmentSheet({
  unitName,
  simTime,
  nurses,
  patients,
  huddle,
}: AssignmentSheetProps) {
  const chargeFirst = [...nurses].sort((a, b) => {
    if (a.role === b.role) return a.name.localeCompare(b.name);
    return a.role === "charge" ? -1 : 1;
  });

  return (
    <div className="assignment-sheet" aria-hidden>
      <header className="assignment-sheet-header">
        <div>
          <div className="assignment-sheet-brand">
            <RelayMark size={22} />
            <span className="assignment-sheet-wordmark">Relay</span>
          </div>
          <h1 className="assignment-sheet-title">Assignment sheet</h1>
          <p className="assignment-sheet-meta">
            {unitName} · {formatSimDate(simTime)} · {formatSimClock(simTime)} UTC
          </p>
        </div>
      </header>

      <div className="assignment-sheet-band" aria-hidden />

      <table>
        <thead>
          <tr>
            <th>Nurse</th>
            <th>Bed</th>
            <th>Patient</th>
            <th>Acuity</th>
            <th>Drip</th>
          </tr>
        </thead>
        <tbody>
          {chargeFirst.map((nurse) => {
            const assigned = patients
              .filter((p) => p.nurseId === nurse.id)
              .sort((a, b) => a.bed.localeCompare(b.bed));
            if (assigned.length === 0) {
              return (
                <tr key={nurse.id}>
                  <td>
                    {nurse.name}
                    {nurse.role === "charge" ? " (Charge)" : ""}
                    {nurse.dripCertified ? " ★" : ""}
                  </td>
                  <td colSpan={4}>—</td>
                </tr>
              );
            }
            return assigned.map((p, i) => (
              <tr key={`${nurse.id}-${p.id}`}>
                {i === 0 && (
                  <td rowSpan={assigned.length}>
                    {nurse.name}
                    {nurse.role === "charge" ? " (Charge)" : ""}
                    {nurse.dripCertified ? " ★" : ""}
                  </td>
                )}
                <td className="tabular-nums">{p.bed}</td>
                <td>{p.name}</td>
                <td className="tabular-nums">{p.acuity}</td>
                <td>{p.requiresDripCert ? "yes" : ""}</td>
              </tr>
            ));
          })}
        </tbody>
      </table>

      {huddle && huddle.staffing.moves.length > 0 && (
        <section className="mt-4">
          <h2 className="text-sm font-bold">Pending moves</h2>
          <ul className="mt-1 text-sm list-disc pl-5">
            {huddle.staffing.moves.map((m, i) => {
              const from = nurses.find((n) => n.id === m.from)?.name ?? m.from;
              const to = nurses.find((n) => n.id === m.to)?.name ?? m.to;
              return (
                <li key={i}>
                  {m.bed}: {from} → {to}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="assignment-sheet-sig">
        <p>
          Charge RN
          <span className="assignment-sheet-sig-line" />
        </p>
        <p className="assignment-sheet-note">★ = infusion certified</p>
      </footer>
    </div>
  );
}
