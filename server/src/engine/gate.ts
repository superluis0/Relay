import type { ActionKind, ActionTier, AssignmentMove, UnitStateSnapshot } from "@relay/shared";

import { assignmentViolations } from "../agents/staffing";
import type { ProposalDraft } from "../agents/types";

const TIERS: Record<ActionKind, ActionTier> = {
  "escalate-rapid-response": 2,
  "hold-med-pending-review": 2,
  "rebalance-assignments": 2,
  "reassign-patient": 2,
  "page-role": 1,
  "notify-provider": 1,
  "update-care-plan": 1,
  "expedite-discharge-review": 1,
  "generate-handoff": 1,
};

export interface GateResult {
  tier: ActionTier;
  status: "pending" | "blocked" | "auto-applied";
  blockedReason?: string;
}

export function tierFor(kind: ActionKind): ActionTier {
  return TIERS[kind];
}

function proposedAssignment(
  state: UnitStateSnapshot,
  moves: AssignmentMove[],
): Record<string, string> {
  const assignment = Object.fromEntries(state.patients.map((patient) => [patient.id, patient.nurseId]));
  for (const move of moves) {
    const patient = state.patients.find((candidate) => candidate.bed === move.bed);
    if (patient) assignment[patient.id] = move.to;
  }
  return assignment;
}

function parsedMoves(draft: ProposalDraft): AssignmentMove[] {
  if (draft.assignmentMoves) return draft.assignmentMoves;
  return draft.evidence.flatMap((evidence) => {
    if (evidence.kind !== "assignment") return [];
    const match = /^(\S+):\s+(\S+)\s+to\s+(\S+)$/.exec(evidence.ref);
    return match ? [{ bed: match[1], from: match[2], to: match[3] }] : [];
  });
}

function medicationInvariantViolation(draft: ProposalDraft): boolean {
  if (draft.kind === "hold-med-pending-review") return false;
  if (draft.kind === "page-role" || draft.kind === "notify-provider") return false;
  const text = [draft.title, draft.detail, ...(draft.effects ?? [])].join(" ");
  return /\b(administer|start|stop|discontinue|change|adjust|increase|decrease|give)\b[^.]{0,80}\b(medication|medicine|dose|lisinopril|atenolol|drug)\b/i.test(
    text,
  );
}

export function evaluateGate(draft: ProposalDraft, state: UnitStateSnapshot): GateResult {
  const tier = tierFor(draft.kind);
  const moves = parsedMoves(draft);
  if ((draft.kind === "rebalance-assignments" || draft.kind === "reassign-patient") && moves.length) {
    const violations = assignmentViolations(state, proposedAssignment(state, moves));
    if (violations.ratio > 0) {
      return {
        tier,
        status: "blocked",
        blockedReason: "Ratio-cap invariant violated by the proposed assignment plan.",
      };
    }
    if (violations.drip > 0) {
      return {
        tier,
        status: "blocked",
        blockedReason: "Drip-certification invariant violated by the proposed assignment plan.",
      };
    }
  }
  if (medicationInvariantViolation(draft)) {
    return {
      tier,
      status: "blocked",
      blockedReason: "Medication changes must be framed as a hold pending provider review.",
    };
  }
  const autoApplied =
    draft.kind === "page-role" || draft.kind === "notify-provider" || draft.kind === "update-care-plan";
  return { tier, status: autoApplied ? "auto-applied" : "pending" };
}
