import type { PatientLive, UnitStateSnapshot, VitalsSample } from "@relay/shared";

import type { AgentOutput } from "./types";

export const WATCH_INDEX_THRESHOLD = 1.5;
export const ALARM_EWS_THRESHOLD = 8;
export const HIGH_INDEX_THRESHOLD = 3;
export const MODERATE_EWS_THRESHOLD = 6;
export const MIN_TREND_SAMPLES = 6;
export const MIN_TREND_SPAN_MINUTES = 90;

/**
 * Partial early-warning signal using NEWS2-style bands. It is not validated
 * NEWS2 because consciousness level and other required inputs are not measured.
 */
export function calculateEws(vitals: VitalsSample): number {
  const rr =
    vitals.rr <= 8 ? 3 : vitals.rr <= 11 ? 1 : vitals.rr <= 20 ? 0 : vitals.rr <= 24 ? 2 : 3;
  const spo2 = vitals.spo2 <= 91 ? 3 : vitals.spo2 <= 93 ? 2 : vitals.spo2 <= 95 ? 1 : 0;
  const temp =
    vitals.temp <= 35
      ? 3
      : vitals.temp <= 36
        ? 1
        : vitals.temp <= 38
          ? 0
          : vitals.temp <= 39
            ? 1
            : 2;
  const sbp =
    vitals.sbp <= 90
      ? 3
      : vitals.sbp <= 100
        ? 2
        : vitals.sbp <= 110
          ? 1
          : vitals.sbp <= 219
            ? 0
            : 3;
  const hr =
    vitals.hr <= 40
      ? 3
      : vitals.hr <= 50
        ? 1
        : vitals.hr <= 90
          ? 0
          : vitals.hr <= 110
            ? 1
            : vitals.hr <= 130
              ? 2
              : 3;
  return rr + spo2 + temp + sbp + hr + (vitals.supplementalO2 ? 2 : 0);
}

export interface VitalSlopes {
  hr: number;
  rr: number;
  temp: number;
  spo2: number;
  sbp: number;
}

function leastSquares(samples: VitalsSample[], key: keyof VitalSlopes): number {
  if (samples.length < 2) return 0;
  const start = Date.parse(samples[0].t);
  const points = samples.map((sample) => ({
    x: (Date.parse(sample.t) - start) / 3_600_000,
    y: sample[key],
  }));
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const denominator = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (denominator === 0) return 0;
  return (
    points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) /
    denominator
  );
}

export function calculateTrend(
  patient: PatientLive,
  simTime: string,
): { slopes: VitalSlopes; index: number } | undefined {
  const cutoff = Date.parse(simTime) - 3 * 3_600_000;
  const samples = patient.recentVitals.filter((sample) => Date.parse(sample.t) >= cutoff);
  const sampleTimes = samples.map((sample) => Date.parse(sample.t));
  const spanMinutes =
    sampleTimes.length === 0
      ? 0
      : (Math.max(...sampleTimes) - Math.min(...sampleTimes)) / 60_000;
  if (samples.length < MIN_TREND_SAMPLES || spanMinutes < MIN_TREND_SPAN_MINUTES) {
    return undefined;
  }
  const slopes: VitalSlopes = {
    hr: leastSquares(samples, "hr"),
    rr: leastSquares(samples, "rr"),
    temp: leastSquares(samples, "temp"),
    spo2: leastSquares(samples, "spo2"),
    sbp: leastSquares(samples, "sbp"),
  };
  const index =
    Math.max(0, slopes.hr / 10) +
    Math.max(0, slopes.rr / 3) +
    Math.max(0, slopes.temp / 0.5) +
    Math.max(0, -slopes.spo2 / 2) +
    Math.max(0, -slopes.sbp / 10);
  return { slopes, index };
}

function slopeSummary(slopes: VitalSlopes): string {
  return `HR ${slopes.hr.toFixed(1)}/h, RR ${slopes.rr.toFixed(1)}/h, temp ${slopes.temp.toFixed(2)} C/h, SpO2 ${slopes.spo2.toFixed(1)}/h, SBP ${slopes.sbp.toFixed(1)}/h`;
}

export function sense(state: UnitStateSnapshot): AgentOutput {
  const output: AgentOutput = { proposals: [], decisions: [], alerts: [], patientStatuses: [] };

  for (const patient of state.patients) {
    const trend = calculateTrend(patient, state.scenario.simTime);
    const summary = trend
      ? slopeSummary(trend.slopes)
      : `Trend not evaluated: requires ${MIN_TREND_SAMPLES} samples spanning ${MIN_TREND_SPAN_MINUTES} minutes`;
    const pendingEscalation = state.proposals.some(
      (proposal) =>
        proposal.agent === "surveillance" &&
        proposal.kind === "escalate-rapid-response" &&
        proposal.patientId === patient.id &&
        proposal.status === "pending",
    );
    const alreadyEscalated = state.proposals.some(
      (proposal) =>
        proposal.agent === "surveillance" &&
        proposal.kind === "escalate-rapid-response" &&
        proposal.patientId === patient.id,
    );
    const escalationFires =
      patient.ews >= ALARM_EWS_THRESHOLD ||
      (trend !== undefined &&
        trend.index >= HIGH_INDEX_THRESHOLD &&
        patient.ews >= MODERATE_EWS_THRESHOLD);

    if (pendingEscalation) {
      output.alerts?.push({
        patientId: patient.id,
        ewsScore: patient.ews,
        slope: summary,
        suppressed: true,
      });
      continue;
    }

    if (escalationFires && !alreadyEscalated) {
      output.proposals.push({
        agent: "surveillance",
        kind: "escalate-rapid-response",
        patientId: patient.id,
        title: `Rapid response evaluation for bed ${patient.bed}`,
        detail: trend
          ? `Partial early-warning score ${patient.ews}; deterioration index ${trend.index.toFixed(2)}.`
          : `Partial early-warning score ${patient.ews}; ${summary.toLowerCase()}.`,
        evidence: [
          { kind: "vital", ref: `EWS ${patient.ews} at ${patient.currentVitals.t}` },
          {
            kind: "vital",
            ref: trend
              ? `${summary}; deterioration index ${trend.index.toFixed(2)}`
              : summary,
          },
        ],
        projectedImpact: "Prompt bedside assessment and stabilization planning.",
        requiresSecondSigner: false,
        effects: ["Rapid response team paged (simulated write-back)"],
      });
      output.decisions.push({
        agent: "surveillance",
        evidence: [
          { kind: "vital", ref: `EWS ${patient.ews} at ${patient.currentVitals.t}` },
          { kind: "vital", ref: summary },
        ],
        rule: `escalation:${patient.id}:${patient.currentVitals.t}`,
        summary: `Escalation threshold reached for bed ${patient.bed}.`,
      });
      output.alerts?.push({
        patientId: patient.id,
        ewsScore: patient.ews,
        slope: summary,
        suppressed: false,
      });
      if (patient.status === "stable") {
        output.patientStatuses?.push({ patientId: patient.id, status: "watch" });
      }
      continue;
    }

    const watchFires =
      trend !== undefined &&
      trend.index >= WATCH_INDEX_THRESHOLD &&
      patient.ews >= 4 &&
      patient.ews < ALARM_EWS_THRESHOLD;
    if (watchFires && patient.status === "watch") {
      output.alerts?.push({
        patientId: patient.id,
        ewsScore: patient.ews,
        slope: summary,
        suppressed: true,
      });
      continue;
    }

    if (watchFires) {
      output.decisions.push({
        agent: "surveillance",
        evidence: [
          { kind: "vital", ref: `${summary}; deterioration index ${trend.index.toFixed(2)}` },
          { kind: "vital", ref: `EWS ${patient.ews}, below alarm threshold ${ALARM_EWS_THRESHOLD}` },
        ],
        rule: `trend-watch:${patient.id}`,
        summary: `Trend watch for bed ${patient.bed}: deterioration detected ahead of the EWS alarm threshold.`,
      });
      output.alerts?.push({
        patientId: patient.id,
        ewsScore: patient.ews,
        slope: summary,
        suppressed: false,
      });
      output.patientStatuses?.push({ patientId: patient.id, status: "watch" });
    }
  }

  return output;
}
