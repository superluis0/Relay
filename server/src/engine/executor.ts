import type { AssignmentMove, Proposal } from "@relay/shared";

import { buildSbar } from "../agents/orchestrator";
import { languageService } from "../llm/service";
import { OntologyStore } from "./ontology";

function auditEffects(store: OntologyStore, proposal: Proposal, actor: string): void {
  for (const effect of proposal.effects ?? []) {
    store.addAudit({
      actor,
      action: proposal.kind,
      proposalId: proposal.id,
      writeBack: effect,
    });
  }
}

export function executeAction(
  store: OntologyStore,
  proposal: Proposal,
  actor: string,
  assignmentMoves: AssignmentMove[] = [],
): void {
  if (proposal.kind === "escalate-rapid-response" && proposal.patientId) {
    store.setPatientStatus(proposal.patientId, "escalated");
    const state = store.snapshot();
    const patient = state.patients.find((candidate) => candidate.id === proposal.patientId);
    store.setSbar(
      (patient && languageService.getSbar(patient)) ?? buildSbar(state, proposal.patientId),
    );
  }

  if (proposal.kind === "rebalance-assignments" || proposal.kind === "reassign-patient") {
    for (const move of assignmentMoves) {
      const patient = store.snapshot().patients.find((candidate) => candidate.bed === move.bed);
      if (!patient) continue;
      store.reassignPatient(patient.id, move.to);
    }
  }

  auditEffects(store, proposal, actor);
}
