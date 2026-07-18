import type { Commitment, DecisionRecord, Proposal } from "@relay/shared";

/** Best-effort patient match without server-side patientId on DecisionRecord. */
export function decisionMatchesPatient(
  d: DecisionRecord,
  patientId: string,
  opts: {
    proposals?: Proposal[];
    commitments?: Commitment[];
    bed?: string;
    name?: string;
  } = {},
): boolean {
  if (d.rule.includes(patientId)) return true;
  if (opts.bed && d.summary.includes(opts.bed)) return true;
  if (opts.name && d.summary.includes(opts.name)) return true;

  if (d.proposalId && opts.proposals) {
    const proposal = opts.proposals.find((p) => p.id === d.proposalId);
    if (proposal?.patientId === patientId) return true;
  }

  if (opts.commitments) {
    const patientCommitmentIds = new Set(
      opts.commitments
        .filter((c) => c.patientId === patientId)
        .map((c) => c.id),
    );
    for (const e of d.evidence) {
      if (e.ref.includes(patientId)) return true;
      if (opts.bed && e.ref.includes(opts.bed)) return true;
      if (e.kind === "commitment") {
        // ref may be "c-hero-5 evening family update overdue"
        const token = e.ref.split(/\s+/)[0];
        if (token && patientCommitmentIds.has(token)) return true;
        for (const cid of patientCommitmentIds) {
          if (e.ref.includes(cid)) return true;
        }
      }
    }
  } else {
    for (const e of d.evidence) {
      if (e.ref.includes(patientId)) return true;
      if (opts.bed && e.ref.includes(opts.bed)) return true;
    }
  }

  return false;
}

export interface DecisionPatientRef {
  id: string;
  bed: string;
  name: string;
}

/**
 * Resolves which patient a decision is about, if any: first via the
 * decision's linked proposal (exact match on patientId), then via
 * fuzzy evidence/rule/summary matching (decisionMatchesPatient) against
 * the roster. Returns null when no patient is resolvable — e.g. unit-wide
 * scans that aren't about any single patient.
 */
export function resolveDecisionPatient(
  decision: DecisionRecord,
  patients: DecisionPatientRef[],
  proposals: Proposal[],
  commitments: Commitment[] = [],
): DecisionPatientRef | null {
  if (decision.proposalId) {
    const proposal = proposals.find((p) => p.id === decision.proposalId);
    if (proposal?.patientId) {
      const patient = patients.find((p) => p.id === proposal.patientId);
      if (patient) return patient;
    }
  }

  for (const patient of patients) {
    if (
      decisionMatchesPatient(decision, patient.id, {
        proposals,
        commitments,
        bed: patient.bed,
        name: patient.name,
      })
    ) {
      return patient;
    }
  }

  return null;
}
