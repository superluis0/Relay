import type { LabSample, UnitStateSnapshot } from "@relay/shared";

import type { AgentOutput } from "./types";

function latestCreatininePair(state: UnitStateSnapshot, patientId: string): [LabSample, LabSample] | undefined {
  const labs = state.patients
    .find((patient) => patient.id === patientId)
    ?.recentLabs.filter((sample) => sample.name === "creatinine");
  if (!labs || labs.length < 2) return undefined;
  return [labs[labs.length - 2], labs[labs.length - 1]];
}

export function sense(state: UnitStateSnapshot): AgentOutput {
  const output: AgentOutput = { proposals: [], decisions: [] };

  for (const bed of ["B2", "B4"]) {
    const patient = state.patients.find((candidate) => candidate.bed === bed);
    if (!patient) continue;
    const rule = `static-readiness:${patient.id}`;
    if (!state.decisions.some((decision) => decision.rule === rule)) {
      output.decisions.push({
        agent: "discharge",
        evidence: patient.dischargeBarriers.map((barrier) => ({
          kind: "transcript" as const,
          ref: barrier.value,
        })),
        rule,
        summary: `${bed} rehabilitation is progressing with ${patient.dischargeBarriers.length} active discharge barriers.`,
      });
    }
  }

  const commitment = state.commitments.find((candidate) => candidate.kind === "med-review");
  if (!commitment) return output;
  const pair = latestCreatininePair(state, commitment.patientId);
  if (!pair || pair[1].value - pair[0].value < 0.1) return output;
  const rule = `discharge-creatinine-rise:${pair[0].t}:${pair[1].t}`;
  if (!state.decisions.some((decision) => decision.rule === rule)) {
    output.decisions.push({
      agent: "discharge",
      evidence: [
        {
          kind: "lab",
          ref: `Creatinine ${pair[0].value.toFixed(4)} mg/dL at ${pair[0].t} to ${pair[1].value.toFixed(4)} mg/dL at ${pair[1].t}.`,
        },
      ],
      rule,
      summary: "Discharge re-forecast: acute kidney injury barrier worsened; readiness moved later.",
    });
  }
  return output;
}
