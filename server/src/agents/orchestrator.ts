import type {
  EvidenceRef,
  HuddleItem,
  HuddlePlan,
  PatientLive,
  SbarDraft,
  UnitStateSnapshot,
} from "@relay/shared";

import { solveStaffing } from "./staffing";
import type { AgentOutput } from "./types";

function priority(state: UnitStateSnapshot, patient: PatientLive): number {
  if (patient.status === "escalated") return 4;
  if (patient.status === "watch") return 3;
  const overdue = state.commitments.some(
    (commitment) => commitment.patientId === patient.id && commitment.status === "overdue",
  );
  return overdue ? 2 : 1;
}

function itemFor(state: UnitStateSnapshot, patient: PatientLive): HuddleItem {
  const overdue = state.commitments.filter(
    (commitment) => commitment.patientId === patient.id && commitment.status === "overdue",
  );
  const evidence: EvidenceRef[] = [
    { kind: "vital", ref: `EWS ${patient.ews} at ${patient.currentVitals.t}` },
  ];
  evidence.push(
    ...overdue.map((commitment) => ({ kind: "commitment" as const, ref: commitment.quote })),
  );
  const headline =
    patient.status === "escalated"
      ? `${patient.bed}: active escalation`
      : patient.status === "watch"
        ? `${patient.bed}: deterioration watch`
        : overdue.length
          ? `${patient.bed}: overdue care commitment`
          : `${patient.bed}: stable plan`;
  const why =
    patient.status === "escalated"
      ? "Escalated patients lead unit coordination."
      : patient.status === "watch"
        ? "Trend signal warrants closer observation."
        : overdue.length
          ? `${overdue.length} operational commitment is overdue.`
          : `${patient.dischargeBarriers.length} discharge barriers remain.`;
  return { rank: 0, patientId: patient.id, headline, why, evidence };
}

export function buildHuddle(state: UnitStateSnapshot): HuddlePlan {
  // Rank by escalation bucket first, then clinical signal within the bucket —
  // early-warning score, then acuity — so a quiet unit still surfaces its
  // highest-risk patients at the top rather than falling back to bed order.
  const score = (patient: PatientLive) =>
    priority(state, patient) * 10_000 + patient.ews * 100 + patient.acuity;
  const items = [...state.patients]
    .sort((left, right) => score(right) - score(left) || left.bed.localeCompare(right.bed))
    .map((patient, index) => ({ ...itemFor(state, patient), rank: index + 1 }));
  return {
    generatedSimTime: state.scenario.simTime,
    items,
    staffing: solveStaffing(state, true).report,
    narrativeSource: "prewarmed",
  };
}

export function buildSbar(state: UnitStateSnapshot, patientId: string): SbarDraft {
  const patient = state.patients.find((candidate) => candidate.id === patientId);
  if (!patient) throw new Error(`Patient ${patientId} not found while building SBAR.`);
  const vital = patient.currentVitals;
  const creatinine = [...patient.recentLabs]
    .reverse()
    .find((sample) => sample.name === "creatinine");
  const prior = [...patient.recentVitals].reverse()[1];
  const trend = prior
    ? `HR ${prior.hr} to ${vital.hr}, RR ${prior.rr} to ${vital.rr}, SpO2 ${prior.spo2}% to ${vital.spo2}%`
    : "trend history is limited";
  const conditions = patient.conditions.map((condition) => condition.value).join(", ") || "none listed";
  const allergies = patient.allergies.map((allergy) => allergy.value).join(", ") || "none listed";
  return {
    situation: `${patient.name} in ${patient.bed}: EWS ${patient.ews}; HR ${vital.hr}, RR ${vital.rr}, SpO2 ${vital.spo2}%, BP ${vital.sbp}/${vital.dbp}, temperature ${vital.temp} C.`,
    background: `Admitted for ${patient.admitReason.value}. Conditions: ${conditions}. Allergies: ${allergies}.`,
    assessment: `${trend}. Latest creatinine ${creatinine ? `${creatinine.value} ${creatinine.unit}` : "not available"}.`,
    recommendation: "Rapid response bedside evaluation and provider/pharmacy medication review.",
    source: "prewarmed",
  };
}

export function sense(_state: UnitStateSnapshot): AgentOutput {
  return { proposals: [], decisions: [] };
}
