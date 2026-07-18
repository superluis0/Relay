import type { HuddlePlan, NurseFixture, PatientLive } from "@relay/shared";

import { formatSimClock, formatSimDate } from "../lib/format";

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
      <header className="mb-4">
        <h1 className="text-xl font-bold">Assignment sheet</h1>
        <p className="text-sm">
          {unitName} · {formatSimDate(simTime)} · {formatSimClock(simTime)} UTC
        </p>
      </header>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border border-black px-2 py-1 text-left">Nurse</th>
            <th className="border border-black px-2 py-1 text-left">Bed</th>
            <th className="border border-black px-2 py-1 text-left">Patient</th>
            <th className="border border-black px-2 py-1 text-left">Acuity</th>
            <th className="border border-black px-2 py-1 text-left">Drip</th>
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
                  <td className="border border-black px-2 py-1">
                    {nurse.name}
                    {nurse.role === "charge" ? " (Charge)" : ""}
                    {nurse.dripCertified ? " ★" : ""}
                  </td>
                  <td className="border border-black px-2 py-1" colSpan={4}>
                    —
                  </td>
                </tr>
              );
            }
            return assigned.map((p, i) => (
              <tr key={`${nurse.id}-${p.id}`}>
                {i === 0 && (
                  <td
                    className="border border-black px-2 py-1 align-top"
                    rowSpan={assigned.length}
                  >
                    {nurse.name}
                    {nurse.role === "charge" ? " (Charge)" : ""}
                    {nurse.dripCertified ? " ★" : ""}
                  </td>
                )}
                <td className="border border-black px-2 py-1 tabular-nums">{p.bed}</td>
                <td className="border border-black px-2 py-1">{p.name}</td>
                <td className="border border-black px-2 py-1 tabular-nums">{p.acuity}</td>
                <td className="border border-black px-2 py-1">
                  {p.requiresDripCert ? "yes" : ""}
                </td>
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

      <footer className="mt-10">
        <p className="text-sm">Charge RN signature: ________________________________</p>
        <p className="mt-1 text-xs text-neutral-600">★ = infusion certified</p>
      </footer>
    </div>
  );
}
