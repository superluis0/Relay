import type {
  Commitment,
  NurseFixture,
  PatientLive,
  Proposal,
} from "@relay/shared";

import { nurseName } from "../lib/format";
import { AgentActivity } from "./AgentActivity";
import { CommitmentChain } from "./CommitmentChain";
import { ProvenanceChip } from "./Chips";
import { Sparkline } from "./Sparkline";
import type { DecisionRecord } from "@relay/shared";

interface PatientFocusProps {
  patient: PatientLive | null;
  nurses: NurseFixture[];
  commitments: Commitment[];
  proposals: Proposal[];
  decisions: DecisionRecord[];
  onOpenProposal?: (id: string) => void;
}

function isCreatinineRising(patient: PatientLive): boolean {
  const creat = patient.recentLabs
    .filter((l) => l.name === "creatinine")
    .sort((a, b) => a.t.localeCompare(b.t));
  if (creat.length < 2) return false;
  return creat[creat.length - 1]!.value > creat[creat.length - 2]!.value;
}

export function PatientFocus({
  patient,
  nurses,
  commitments,
  proposals,
  decisions,
  onOpenProposal,
}: PatientFocusProps) {
  if (!patient) {
    return (
      <main className="col-panel flex items-center justify-center text-sm text-zinc-500">
        Select a bed to focus
      </main>
    );
  }

  const patientCommitments = commitments.filter((c) => c.patientId === patient.id);
  const creatRising = isCreatinineRising(patient);
  const spo2 = patient.recentVitals.map((v) => v.spo2);
  const hr = patient.recentVitals.map((v) => v.hr);
  const temp = patient.recentVitals.map((v) => v.temp);

  // Newest labs first for display, unique-ish rows
  const labs = [...patient.recentLabs].sort((a, b) => b.t.localeCompare(a.t));

  return (
    <main
      className={`col-panel overflow-y-auto${patient.status === "escalated" ? " patient-focus-escalated" : ""}`}
    >
      <section className="panel-section">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
              <span className="tabular-nums text-zinc-400 mr-2">{patient.bed}</span>
              {patient.name}
            </h2>
            <p className="mt-1 text-sm text-zinc-300">
              {patient.admitReason.value}{" "}
              <ProvenanceChip provenance={patient.admitReason.provenance} />
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {patient.age}
              {patient.sex === "female" ? "F" : "M"} · RN{" "}
              {nurseName(nurses, patient.nurseId)} · acuity {patient.acuity}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {patient.allergies.map((a, i) => (
              <span key={i} className="chip chip-allergy">
                {a.value}
              </span>
            ))}
          </div>
        </div>

        {patient.meds.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {patient.meds.map((m, i) => (
              <li key={i} className="chip chip-med">
                <span className="font-medium text-zinc-200">{m.name}</span>
                <span className="text-zinc-500">
                  {" "}
                  {m.dose} {m.route} · {m.frequency}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <VitalSpark label="SpO2" unit="%" values={spo2} color="var(--spark-spo2)" latest={patient.currentVitals.spo2} />
          <VitalSpark label="HR" unit="bpm" values={hr} color="var(--spark-hr)" latest={patient.currentVitals.hr} />
          <VitalSpark label="Temp" unit="°C" values={temp} color="var(--spark-temp)" latest={patient.currentVitals.temp} />
        </div>
        <p className="mt-1 text-[10px] text-zinc-600">Vitals · trailing ~3h window</p>

        <div className="mt-4">
          <h3 className="section-title mb-1.5">Recent labs</h3>
          <div className="overflow-x-auto">
            <table className="labs-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Lab</th>
                  <th>Value</th>
                  <th>Unit</th>
                </tr>
              </thead>
              <tbody>
                {labs.slice(0, 12).map((lab, i) => {
                  const rising = lab.name === "creatinine" && creatRising;
                  return (
                    <tr key={`${lab.t}-${lab.name}-${i}`}>
                      <td className="tabular-nums text-zinc-500">{lab.t.slice(0, 10)}</td>
                      <td className={rising ? "font-bold text-amber-200" : ""}>{lab.name}</td>
                      <td className={`tabular-nums ${rising ? "font-bold text-amber-200" : ""}`}>
                        {typeof lab.value === "number" ? lab.value.toFixed(lab.value < 10 ? 2 : 1) : lab.value}
                      </td>
                      <td className="text-zinc-500">{lab.unit}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="panel-section">
        <h2 className="section-title">Commitment chain</h2>
        <CommitmentChain
          commitments={patientCommitments}
          proposals={proposals}
          onOpenProposal={onOpenProposal}
        />
      </section>

      <AgentActivity decisions={decisions} />
    </main>
  );
}

function VitalSpark({
  label,
  unit,
  values,
  color,
  latest,
}: {
  label: string;
  unit: string;
  values: number[];
  color: string;
  latest: number;
}) {
  return (
    <div className="vital-tile">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</span>
        <span className="tabular-nums text-sm font-medium text-zinc-100">
          {typeof latest === "number" ? (Number.isInteger(latest) ? latest : latest.toFixed(1)) : latest}
          <span className="ml-0.5 text-[10px] font-normal text-zinc-500">{unit}</span>
        </span>
      </div>
      <Sparkline
        width={120}
        height={32}
        className="mt-1 w-full"
        series={[{ values, stroke: color, strokeWidth: 1.4 }]}
      />
    </div>
  );
}
