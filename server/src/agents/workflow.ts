import type { Commitment, LabSample, UnitStateSnapshot } from "@relay/shared";

import type { AgentOutput } from "./types";

function minuteOfDay(simTime: string): number {
  const date = new Date(simTime);
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function creatininePair(state: UnitStateSnapshot, patientId: string): [LabSample, LabSample] | undefined {
  const samples = state.patients
    .find((patient) => patient.id === patientId)
    ?.recentLabs.filter((sample) => sample.name === "creatinine");
  if (!samples || samples.length < 2) return undefined;
  return [samples[samples.length - 2], samples[samples.length - 1]];
}

function medReviewCommitment(state: UnitStateSnapshot): Commitment | undefined {
  return state.commitments.find(
    (commitment) => commitment.kind === "med-review" && /creatinine/i.test(commitment.trigger ?? ""),
  );
}

export function sense(state: UnitStateSnapshot): AgentOutput {
  const output: AgentOutput = {
    proposals: [],
    decisions: [],
    commitmentStatuses: [],
  };
  const time = minuteOfDay(state.scenario.simTime);

  for (const commitment of state.commitments) {
    if (commitment.schedule === "daily-0600" && commitment.status === "active") {
      const patient = state.patients.find((candidate) => candidate.id === commitment.patientId);
      const hasMorningLabs = patient?.recentLabs.some(
        (sample) => sample.t.slice(0, 10) === state.scenario.simTime.slice(0, 10),
      );
      if (hasMorningLabs) {
        output.commitmentStatuses?.push({
          commitmentId: commitment.id,
          status: "done",
          auditAction: `Daily laboratory commitment ${commitment.id} satisfied by observed morning results.`,
        });
      }
    }

    if (commitment.schedule === "each-shift") {
      if (time >= 660 && commitment.status !== "done" && commitment.status !== "overdue") {
        output.commitmentStatuses?.push({
          commitmentId: commitment.id,
          status: "overdue",
          auditAction: `Each-shift commitment ${commitment.id} became overdue at 11:00.`,
        });
        const rule = `commitment-overdue:${commitment.id}`;
        if (!state.decisions.some((decision) => decision.rule === rule)) {
          output.decisions.push({
            agent: "workflow",
            evidence: [{ kind: "commitment", ref: commitment.quote }],
            rule,
            summary: `${commitment.description} is overdue.`,
          });
        }
      } else if (time >= 540 && commitment.status === "active") {
        output.commitmentStatuses?.push({
          commitmentId: commitment.id,
          status: "due",
          auditAction: `Each-shift commitment ${commitment.id} became due at 09:00.`,
        });
      }
    }
  }

  const commitment = medReviewCommitment(state);
  if (commitment) {
    const pair = creatininePair(state, commitment.patientId);
    const existing = state.proposals.some(
      (proposal) =>
        proposal.agent === "workflow" &&
        proposal.kind === "hold-med-pending-review" &&
        proposal.patientId === commitment.patientId,
    );
    if (pair && pair[1].value - pair[0].value >= 0.1 && !existing) {
      const labEvidence = `Creatinine ${pair[0].value.toFixed(4)} mg/dL at ${pair[0].t} to ${pair[1].value.toFixed(4)} mg/dL at ${pair[1].t}.`;
      output.proposals.push({
        agent: "workflow",
        kind: "hold-med-pending-review",
        patientId: commitment.patientId,
        title: "Hold next lisinopril dose pending provider review",
        detail: "Rising creatinine activated the renal medication review commitment.",
        evidence: [
          { kind: "lab", ref: labEvidence },
          { kind: "commitment", ref: commitment.quote },
        ],
        projectedImpact: "Avoid an unreviewed dose while renal function is worsening.",
        requiresSecondSigner: false,
        effects: ["Next lisinopril dose marked hold-pending-provider-review (simulated write-back)"],
      });
      output.decisions.push({
        agent: "workflow",
        evidence: [
          { kind: "lab", ref: labEvidence },
          { kind: "commitment", ref: commitment.quote },
        ],
        rule: `creatinine-rise:${pair[0].t}:${pair[1].t}`,
        summary: "Renal trend activated the medication review commitment.",
      });
      output.commitmentStatuses?.push({
        commitmentId: commitment.id,
        status: "escalated",
        auditAction: `Medication review commitment ${commitment.id} escalated on a new creatinine rise.`,
      });
    }
  }

  return output;
}
