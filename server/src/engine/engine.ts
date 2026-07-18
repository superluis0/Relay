import type {
  AssignmentMove,
  Commitment,
  NurseFixture,
  PatientFixture,
  Proposal,
  ScenarioStatus,
  UnitStateSnapshot,
} from "@relay/shared";

import { sense as coordinationSense } from "../agents/coordination";
import { sense as dischargeSense } from "../agents/discharge";
import { buildHuddle, sense as orchestratorSense } from "../agents/orchestrator";
import { sense as staffingSense } from "../agents/staffing";
import { sense as surveillanceSense } from "../agents/surveillance";
import type { AgentOutput, ProposalDraft } from "../agents/types";
import { sense as workflowSense } from "../agents/workflow";
import { languageService } from "../llm/service";
import { executeAction } from "./executor";
import { evaluateGate } from "./gate";
import { OntologyStore, type IngestionBatch } from "./ontology";

export class RuntimeHttpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export class NightingaleEngine {
  readonly store: OntologyStore;
  private readonly assignmentPlans = new Map<string, AssignmentMove[]>();

  constructor(
    runId: string,
    unitName: string,
    patients: PatientFixture[],
    nurses: NurseFixture[],
    commitments: Commitment[],
    scenario: ScenarioStatus,
  ) {
    this.store = new OntologyStore(runId, unitName, patients, nurses, commitments, scenario);
  }

  state(): UnitStateSnapshot {
    return this.store.snapshot();
  }

  ingest(batch: IngestionBatch): UnitStateSnapshot {
    this.store.ingest(batch);
    this.runAgents();
    return this.state();
  }

  setPlaying(playing: boolean, speed?: number): void {
    this.store.setPlaying(playing, speed);
  }

  private processOutput(output: AgentOutput): void {
    for (const update of output.patientStatuses ?? []) {
      this.store.setPatientStatus(update.patientId, update.status);
    }
    for (const update of output.commitmentStatuses ?? []) {
      const before = this.state().commitments.find((commitment) => commitment.id === update.commitmentId);
      if (!before || before.status === update.status) continue;
      this.store.setCommitmentStatus(update.commitmentId, update.status);
      this.store.addAudit({ actor: "workflow", action: update.auditAction });
    }
    for (const alert of output.alerts ?? []) {
      this.store.addAlert(alert);
    }
    for (const decision of output.decisions) {
      const duplicate = this.state().decisions.some(
        (existing) => existing.agent === decision.agent && existing.rule === decision.rule,
      );
      if (!duplicate) this.store.addDecision(decision);
    }
    for (const proposal of output.proposals) {
      this.submitProposal(proposal);
    }
  }

  submitProposal(draft: ProposalDraft): Proposal | undefined {
    const duplicate = this.state().proposals.some(
      (proposal) =>
        proposal.agent === draft.agent &&
        proposal.kind === draft.kind &&
        proposal.patientId === draft.patientId &&
        (proposal.status === "pending" || proposal.status === "blocked"),
    );
    if (duplicate) return undefined;
    const gate = evaluateGate(draft, this.state());
    const proposal = this.store.addProposal({
      agent: draft.agent,
      kind: draft.kind,
      tier: gate.tier,
      patientId: draft.patientId,
      title: draft.title,
      detail: draft.detail,
      evidence: draft.evidence,
      projectedImpact: draft.projectedImpact,
      status: gate.status,
      blockedReason: gate.blockedReason,
      requiresSecondSigner: draft.requiresSecondSigner ?? gate.tier === 3,
      effects: draft.effects,
    });
    this.assignmentPlans.set(proposal.id, draft.assignmentMoves ?? []);
    if (proposal.status === "blocked") {
      this.store.addAudit({
        actor: "gate",
        action: `Blocked ${proposal.kind}: ${proposal.blockedReason}`,
        proposalId: proposal.id,
      });
    } else if (proposal.status === "auto-applied") {
      executeAction(this.store, proposal, proposal.agent, this.assignmentPlans.get(proposal.id));
    }
    return proposal;
  }

  private arbitrateConflicts(): void {
    const state = this.state();
    const medication = state.proposals.filter(
      (proposal) => proposal.kind === "hold-med-pending-review" && proposal.status === "pending",
    );
    const staffing = state.proposals.filter(
      (proposal) => proposal.kind === "rebalance-assignments" && proposal.status === "pending",
    );
    for (const med of medication) {
      const patient = state.patients.find((candidate) => candidate.id === med.patientId);
      if (!patient) continue;
      const conflict = staffing.find((proposal) =>
        (this.assignmentPlans.get(proposal.id) ?? []).some((move) => move.bed === patient.bed),
      );
      if (!conflict) continue;
      this.store.updateProposal(conflict.id, {
        status: "superseded",
        decidedBy: "orchestrator",
        decidedSimTime: state.scenario.simTime,
        decidedSeq: state.seq + 1,
      });
      this.store.addDecision({
        agent: "orchestrator",
        evidence: [
          { kind: "policy", ref: `Medication action ${med.id} requires assignment continuity.` },
          { kind: "assignment", ref: `Staffing proposal ${conflict.id} moves ${patient.bed}.` },
        ],
        rule: `conflict:${med.id}:${conflict.id}`,
        summary: `Staffing proposal ${conflict.id} was superseded to preserve continuity during medication review.`,
      });
    }
  }

  runAgents(): void {
    const senses = [
      surveillanceSense,
      workflowSense,
      coordinationSense,
      staffingSense,
      dischargeSense,
      orchestratorSense,
    ];
    for (const sense of senses) this.processOutput(sense(this.state()));
    this.arbitrateConflicts();
  }

  buildHuddle(): UnitStateSnapshot["huddle"] {
    const state = this.state();
    const huddle = buildHuddle(state);
    Object.assign(huddle, languageService.getHuddleNarrative(huddle, state.patients));
    this.store.setHuddle(huddle);
    return huddle;
  }

  approve(id: string, actor: string): UnitStateSnapshot {
    const proposal = this.state().proposals.find((candidate) => candidate.id === id);
    if (!proposal) throw new RuntimeHttpError(404, `Proposal ${id} was not found.`);
    if (proposal.status === "blocked") {
      throw new RuntimeHttpError(409, `Proposal ${id} is blocked: ${proposal.blockedReason}`);
    }
    if (proposal.status === "approved" || proposal.status === "auto-applied") return this.state();
    if (proposal.status !== "pending") {
      throw new RuntimeHttpError(409, `Proposal ${id} cannot be approved from status ${proposal.status}.`);
    }
    const before = this.state();
    const approved = this.store.updateProposal(id, {
      status: "approved",
      decidedBy: actor,
      decidedSimTime: before.scenario.simTime,
      decidedSeq: before.seq + 1,
    });
    if (!approved) throw new RuntimeHttpError(404, `Proposal ${id} was not found.`);
    this.store.addAudit({ actor, action: `Approved ${approved.kind}`, proposalId: approved.id });
    executeAction(this.store, approved, actor, this.assignmentPlans.get(id));
    this.runAgents();
    return this.state();
  }

  deny(id: string, actor: string): UnitStateSnapshot {
    const proposal = this.state().proposals.find((candidate) => candidate.id === id);
    if (!proposal) throw new RuntimeHttpError(404, `Proposal ${id} was not found.`);
    if (proposal.status === "denied") return this.state();
    if (proposal.status !== "pending") {
      throw new RuntimeHttpError(409, `Proposal ${id} cannot be denied from status ${proposal.status}.`);
    }
    const before = this.state();
    this.store.updateProposal(id, {
      status: "denied",
      decidedBy: actor,
      decidedSimTime: before.scenario.simTime,
      decidedSeq: before.seq + 1,
    });
    this.store.addAudit({ actor, action: `Denied ${proposal.kind}`, proposalId: proposal.id });
    return this.state();
  }
}
