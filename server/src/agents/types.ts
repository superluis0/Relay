import type {
  ActionKind,
  ActionTier,
  AgentId,
  AssignmentMove,
  CommitmentStatus,
  DecisionRecord,
  EvidenceRef,
  EwsAlert,
  Proposal,
} from "@relay/shared";

export interface ProposalDraft {
  agent: AgentId;
  kind: ActionKind;
  tier?: ActionTier;
  patientId?: string;
  title: string;
  detail: string;
  evidence: EvidenceRef[];
  projectedImpact: string;
  requiresSecondSigner?: boolean;
  effects?: string[];
  assignmentMoves?: AssignmentMove[];
}

export type DecisionDraft = Pick<
  DecisionRecord,
  "agent" | "evidence" | "rule" | "summary" | "proposalId"
>;

export interface AgentOutput {
  proposals: ProposalDraft[];
  decisions: DecisionDraft[];
  alerts?: EwsAlert[];
  patientStatuses?: { patientId: string; status: "stable" | "watch" | "escalated" | "recovering" }[];
  commitmentStatuses?: { commitmentId: string; status: CommitmentStatus; auditAction: string }[];
}

export function emptyOutput(): AgentOutput {
  return { proposals: [], decisions: [] };
}

export function hasProposal(
  proposals: Proposal[],
  agent: AgentId,
  kind: ActionKind,
  patientId: string | undefined,
  statuses?: Proposal["status"][],
): boolean {
  return proposals.some(
    (proposal) =>
      proposal.agent === agent &&
      proposal.kind === kind &&
      proposal.patientId === patientId &&
      (!statuses || statuses.includes(proposal.status)),
  );
}
