import { useState } from "react";
import type { Commitment, NurseFixture, PatientLive, Proposal } from "@relay/shared";
import { ChevronDown, ChevronRight, Pin, PinOff } from "lucide-react";

import { nurseName } from "../lib/format";
import { CommitmentChain } from "./CommitmentChain";
import { ProposalCard, useArrivalGlow } from "./ProposalCard";
import { Sparkline } from "./Sparkline";
import type { DataSource } from "../state/commands";

interface PatientFocusProps {
  patient: PatientLive | null;
  nurses: NurseFixture[];
  commitments: Commitment[];
  proposals: Proposal[];
  pinned: boolean;
  highlightProposal?: string | null;
  source: DataSource;
  onUnpin: () => void;
  onOpenProposal?: (id: string) => void;
  onCommandError?: (message: string) => void;
}

function isCreatinineRising(patient: PatientLive): boolean {
  const creat = patient.recentLabs
    .filter((l) => l.name === "creatinine")
    .sort((a, b) => a.t.localeCompare(b.t));
  if (creat.length < 2) return false;
  return creat[creat.length - 1]!.value > creat[creat.length - 2]!.value;
}

type VitalKey = "spo2" | "hr" | "temp" | "rr" | "sbp";

/** Rising is adverse for HR/RR/temp; falling is adverse for SpO2/SBP. */
function isAdverseDirection(key: VitalKey, dir: "up" | "down" | "flat"): boolean {
  if (dir === "flat") return false;
  if (key === "hr" || key === "rr" || key === "temp") return dir === "up";
  if (key === "spo2" || key === "sbp") return dir === "down";
  return false;
}

function trendFromSeries(values: number[]): {
  dir: "up" | "down" | "flat";
  arrow: string;
  label: string;
} {
  if (values.length < 2) {
    return { dir: "flat", arrow: "→", label: "steady" };
  }
  const prev = values[values.length - 2]!;
  const latest = values[values.length - 1]!;
  if (latest > prev) return { dir: "up", arrow: "↑", label: "rising" };
  if (latest < prev) return { dir: "down", arrow: "↓", label: "falling" };
  return { dir: "flat", arrow: "→", label: "steady" };
}

/**
 * The focus column: one patient at full fidelity — and their pending
 * decisions inline, so the place you read the evidence is the place you act.
 */
export function PatientFocus({
  patient,
  nurses,
  commitments,
  proposals,
  pinned,
  highlightProposal,
  source,
  onUnpin,
  onOpenProposal,
  onCommandError,
}: PatientFocusProps) {
  const [labsOpen, setLabsOpen] = useState(false);
  const patientPending = patient
    ? proposals.filter(
        (p) => p.patientId === patient.id && p.status === "pending" && p.tier >= 2,
      )
    : [];
  const glowing = useArrivalGlow(patientPending.map((p) => p.id));

  if (!patient) {
    return (
      <main className="col-panel flex items-center justify-center text-sm text-zinc-500">
        Select a bed to focus
      </main>
    );
  }

  const patientCommitments = commitments.filter((c) => c.patientId === patient.id);
  const patientBlocked = proposals.filter(
    (p) => p.patientId === patient.id && p.status === "blocked",
  );
  const creatRising = isCreatinineRising(patient);
  const spo2 = patient.recentVitals.map((v) => v.spo2);
  const hr = patient.recentVitals.map((v) => v.hr);
  const temp = patient.recentVitals.map((v) => v.temp);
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
              {pinned ? (
                <button
                  type="button"
                  className="focus-pin"
                  title="Following this patient — click to return to auto-follow"
                  aria-label="Unpin patient"
                  onClick={onUnpin}
                >
                  <Pin size={12} />
                </button>
              ) : (
                <span
                  className="focus-pin focus-pin-auto"
                  title="Auto-following the highest-priority patient"
                >
                  <PinOff size={12} aria-hidden="true" />
                </span>
              )}
            </h2>
            <p className="mt-1 text-sm text-zinc-300">{patient.admitReason.value}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {patient.age}
              {patient.sex === "female" ? "F" : "M"} · RN {nurseName(nurses, patient.nurseId)} ·
              acuity {patient.acuity}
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
          <VitalSpark
            label="SpO2"
            unit="%"
            vitalKey="spo2"
            values={spo2}
            color="var(--spark-spo2)"
            latest={patient.currentVitals.spo2}
            patientStatus={patient.status}
          />
          <VitalSpark
            label="HR"
            unit="bpm"
            vitalKey="hr"
            values={hr}
            color="var(--spark-hr)"
            latest={patient.currentVitals.hr}
            patientStatus={patient.status}
          />
          <VitalSpark
            label="Temp"
            unit="°C"
            vitalKey="temp"
            values={temp}
            color="var(--spark-temp)"
            latest={patient.currentVitals.temp}
            patientStatus={patient.status}
          />
        </div>
        <p className="mt-1 text-[10px] text-zinc-600">Vitals · trailing ~3h window</p>
      </section>

      {(patientPending.length > 0 || patientBlocked.length > 0) && (
        <section className="panel-section">
          <h2 className="section-title">Needs decision</h2>
          <div className="space-y-2">
            {patientPending.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                patients={[patient]}
                source={source}
                highlight={p.id === highlightProposal}
                mode="pending"
                glow={glowing.has(p.id)}
                showPatient={false}
                onCommandError={onCommandError}
              />
            ))}
            {patientBlocked.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                patients={[patient]}
                source={source}
                highlight={p.id === highlightProposal}
                mode="blocked"
                glow={false}
                showPatient={false}
                onCommandError={onCommandError}
              />
            ))}
          </div>
        </section>
      )}

      <section className="panel-section">
        <h2 className="section-title">Commitment chain</h2>
        <CommitmentChain
          commitments={patientCommitments}
          proposals={proposals}
          onOpenProposal={onOpenProposal}
        />
      </section>

      <section className="panel-section">
        <button
          type="button"
          className="rail-subtitle rail-disclosure"
          onClick={() => setLabsOpen((v) => !v)}
          aria-expanded={labsOpen}
        >
          {labsOpen ? (
            <ChevronDown size={12} aria-hidden="true" />
          ) : (
            <ChevronRight size={12} aria-hidden="true" />
          )}
          Recent labs · {labs.length}
        </button>
        {labsOpen && (
          <div className="mt-2 overflow-x-auto">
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
                        {typeof lab.value === "number"
                          ? lab.value.toFixed(lab.value < 10 ? 2 : 1)
                          : lab.value}
                      </td>
                      <td className="text-zinc-500">{lab.unit}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

function VitalSpark({
  label,
  unit,
  vitalKey,
  values,
  color,
  latest,
  patientStatus,
}: {
  label: string;
  unit: string;
  vitalKey: VitalKey;
  values: number[];
  color: string;
  latest: number;
  patientStatus: PatientLive["status"];
}) {
  const trend = trendFromSeries(values);
  const adverse = isAdverseDirection(vitalKey, trend.dir);
  const critical = adverse && (patientStatus === "watch" || patientStatus === "escalated");
  const trendClass = critical
    ? "vital-trend vital-trend-critical"
    : adverse
      ? "vital-trend vital-trend-adverse"
      : "vital-trend";

  return (
    <div className="vital-tile">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</span>
        <span className="vital-value">
          {typeof latest === "number"
            ? Number.isInteger(latest)
              ? latest
              : latest.toFixed(1)
            : latest}
          <span className="ml-0.5 text-[10px] font-normal text-zinc-500">{unit}</span>
          <span className={trendClass} aria-label={trend.label}>
            {trend.arrow}
          </span>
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
