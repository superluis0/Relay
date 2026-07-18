import type { Proposal, UnitStateSnapshot } from "@relay/shared";

import type { AgentOutput } from "./types";

function wasCoordinated(state: UnitStateSnapshot, proposal: Proposal): boolean {
  return state.decisions.some(
    (decision) =>
      decision.agent === "coordination" && decision.rule === `coordinate-approved:${proposal.id}`,
  );
}

export function sense(state: UnitStateSnapshot): AgentOutput {
  const output: AgentOutput = { proposals: [], decisions: [] };
  const approvals = state.proposals.filter(
    (proposal) =>
      proposal.status === "approved" &&
      (proposal.kind === "escalate-rapid-response" || proposal.kind === "hold-med-pending-review"),
  );

  for (const approval of approvals) {
    if (wasCoordinated(state, approval)) continue;
    const communication = state.commitments.find(
      (commitment) =>
        commitment.patientId === approval.patientId &&
        commitment.kind === "communication" &&
        commitment.schedule === "every-evening",
    );
    const rapidResponse = approval.kind === "escalate-rapid-response";
    const roles = rapidResponse ? "pharmacy, provider, and case-management" : "provider and pharmacy";
    const evidence = [...approval.evidence];
    if (rapidResponse && communication) {
      evidence.push({ kind: "commitment", ref: communication.quote });
    }
    const effects = rapidResponse
      ? [
          "Pharmacy paged for renal dosing review (simulated write-back)",
          "Provider paged for bedside evaluation (simulated write-back)",
          "Case-management paged for family notification (simulated write-back)",
        ]
      : [
          "Provider paged for medication review (simulated write-back)",
          "Pharmacy paged for renal dosing review (simulated write-back)",
        ];
    output.proposals.push({
      agent: "coordination",
      kind: "page-role",
      patientId: approval.patientId,
      title: `Coordinate ${roles}`,
      detail: `Routes the approved ${approval.kind} action to ${roles}.`,
      evidence,
      projectedImpact: "Close the loop with accountable clinical roles.",
      effects,
    });
    output.decisions.push({
      agent: "coordination",
      evidence,
      rule: `coordinate-approved:${approval.id}`,
      summary: `Approved action ${approval.id} routed to ${roles}.`,
    });
  }
  return output;
}
