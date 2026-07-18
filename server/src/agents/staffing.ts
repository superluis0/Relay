import type {
  AssignmentMove,
  PatientLive,
  StaffingSolveReport,
  UnitStateSnapshot,
} from "@relay/shared";

import type { AgentOutput, ProposalDraft } from "./types";

interface PlanResult {
  report: StaffingSolveReport;
  assignment: Record<string, string>;
}

function patientLoad(patient: PatientLive): number {
  return patient.acuity + (patient.oneToOne ? 3 : 0) + (patient.status === "escalated" ? 2 : 0);
}

function loadVector(state: UnitStateSnapshot, assignment: Record<string, string>): number[] {
  return state.nurses.map((nurse) =>
    state.patients
      .filter((patient) => assignment[patient.id] === nurse.id)
      .reduce((sum, patient) => sum + patientLoad(patient), 0),
  );
}

function sigma(values: number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

function objective(state: UnitStateSnapshot, assignment: Record<string, string>): [number, number] {
  const loads = loadVector(state, assignment);
  return [Math.max(...loads), sigma(loads)];
}

function better(left: [number, number], right: [number, number]): boolean {
  return left[0] < right[0] || (left[0] === right[0] && left[1] < right[1] - 1e-12);
}

function equalObjective(left: [number, number], right: [number, number]): boolean {
  return left[0] === right[0] && Math.abs(left[1] - right[1]) < 1e-12;
}

export function assignmentViolations(
  state: UnitStateSnapshot,
  assignment: Record<string, string>,
): { ratio: number; drip: number } {
  let ratio = 0;
  let drip = 0;
  for (const nurse of state.nurses) {
    const count = state.patients.filter((patient) => assignment[patient.id] === nurse.id).length;
    if (count > nurse.maxRatio) ratio += 1;
  }
  for (const patient of state.patients) {
    const nurse = state.nurses.find((candidate) => candidate.id === assignment[patient.id]);
    if (patient.requiresDripCert && !nurse?.dripCertified) drip += 1;
  }
  return { ratio, drip };
}

function exhaustiveSearch(state: UnitStateSnapshot): Record<string, string> {
  const patients = [...state.patients].sort((a, b) => a.bed.localeCompare(b.bed));
  const certified = state.nurses.filter((nurse) => nurse.dripCertified);
  const uncertified = state.nurses.filter((nurse) => !nurse.dripCertified);
  const nurses = [...uncertified, ...certified];
  let best: Record<string, string> | undefined;
  let bestObjective: [number, number] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  let bestHandoffs = Number.POSITIVE_INFINITY;
  let bestPolicyViolations = -1;
  const candidate: Record<string, string> = {};
  const counts: Record<string, number> = Object.fromEntries(state.nurses.map((nurse) => [nurse.id, 0]));

  const visit = (index: number): void => {
    if (index === patients.length) {
      const score = objective(state, candidate);
      const handoffs = patients.filter((patient) => candidate[patient.id] !== patient.nurseId).length;
      const violations = assignmentViolations(state, candidate);
      const policyViolations = violations.ratio + violations.drip;
      const preferredTie =
        policyViolations > bestPolicyViolations ||
        (policyViolations === bestPolicyViolations && handoffs < bestHandoffs);
      if (better(score, bestObjective) || (equalObjective(score, bestObjective) && preferredTie)) {
        bestObjective = score;
        best = { ...candidate };
        bestHandoffs = handoffs;
        bestPolicyViolations = policyViolations;
      }
      return;
    }
    const patient = patients[index];
    for (const nurse of nurses) {
      candidate[patient.id] = nurse.id;
      counts[nurse.id] += 1;
      visit(index + 1);
      counts[nurse.id] -= 1;
    }
  };
  visit(0);
  if (!best) throw new Error("No feasible staffing assignment exists for the current census.");
  return best;
}

function isSafe(state: UnitStateSnapshot, assignment: Record<string, string>): boolean {
  const violations = assignmentViolations(state, assignment);
  return violations.ratio === 0 && violations.drip === 0;
}

function greedyLocalSearch(state: UnitStateSnapshot): Record<string, string> {
  const patients = [...state.patients].sort(
    (left, right) => patientLoad(right) - patientLoad(left) || left.bed.localeCompare(right.bed),
  );
  const assignment: Record<string, string> = {};
  const counts = Object.fromEntries(state.nurses.map((nurse) => [nurse.id, 0]));
  const loads = Object.fromEntries(state.nurses.map((nurse) => [nurse.id, 0]));
  for (const patient of patients) {
    const eligible = state.nurses
      .filter(
        (nurse) =>
          counts[nurse.id] < nurse.maxRatio && (!patient.requiresDripCert || nurse.dripCertified),
      )
      .sort(
        (left, right) =>
          loads[left.id] - loads[right.id] ||
          Number(right.id === patient.nurseId) - Number(left.id === patient.nurseId) ||
          left.id.localeCompare(right.id),
      );
    const nurse = eligible[0];
    if (!nurse) throw new Error("No feasible greedy staffing seed exists for the current census.");
    assignment[patient.id] = nurse.id;
    counts[nurse.id] += 1;
    loads[nurse.id] += patientLoad(patient);
  }

  let current = { ...assignment };
  let changed = true;
  while (changed) {
    changed = false;
    let best = current;
    let bestScore = objective(state, current);
    for (const patient of patients) {
      for (const nurse of state.nurses) {
        if (current[patient.id] === nurse.id) continue;
        const moved = { ...current, [patient.id]: nurse.id };
        const score = objective(state, moved);
        if (isSafe(state, moved) && better(score, bestScore)) {
          best = moved;
          bestScore = score;
        }
      }
    }
    for (let leftIndex = 0; leftIndex < patients.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < patients.length; rightIndex += 1) {
        const left = patients[leftIndex];
        const right = patients[rightIndex];
        if (current[left.id] === current[right.id]) continue;
        const swapped = {
          ...current,
          [left.id]: current[right.id],
          [right.id]: current[left.id],
        };
        const score = objective(state, swapped);
        if (isSafe(state, swapped) && better(score, bestScore)) {
          best = swapped;
          bestScore = score;
        }
      }
    }
    if (best !== current) {
      current = best;
      changed = true;
    }
  }
  return current;
}

export function solveStaffing(state: UnitStateSnapshot, constrained = true): PlanResult {
  const before = Object.fromEntries(state.patients.map((patient) => [patient.id, patient.nurseId]));
  // Display-only timing — must not feed decisions or determinism assertions.
  const started = Date.now();
  const assignment = constrained ? greedyLocalSearch(state) : exhaustiveSearch(state);
  const solveMs = Math.max(0, Date.now() - started);
  const beforeLoads = loadVector(state, before);
  const afterLoads = loadVector(state, assignment);
  const moves: AssignmentMove[] = state.patients
    .filter((patient) => assignment[patient.id] !== patient.nurseId)
    .sort((a, b) => a.bed.localeCompare(b.bed))
    .map((patient) => ({ bed: patient.bed, from: patient.nurseId, to: assignment[patient.id] }));
  const violations = assignmentViolations(state, assignment);
  return {
    assignment,
    report: {
      sigmaBefore: sigma(beforeLoads),
      sigmaAfter: sigma(afterLoads),
      maxLoadBefore: Math.max(...beforeLoads),
      maxLoadAfter: Math.max(...afterLoads),
      ratioViolations: violations.ratio,
      handoffs: moves.length,
      solveMs,
      moves,
    },
  };
}

function planProposal(
  state: UnitStateSnapshot,
  result: PlanResult,
  title: string,
  patientId?: string,
): ProposalDraft {
  const evidence = result.report.moves.map((move) => ({
    kind: "assignment" as const,
    ref: `${move.bed}: ${move.from} to ${move.to}`,
  }));
  return {
    agent: "staffing",
    kind: "rebalance-assignments",
    patientId,
    title,
    detail: `Max load ${result.report.maxLoadBefore} to ${result.report.maxLoadAfter}; sigma ${result.report.sigmaBefore.toFixed(3)} to ${result.report.sigmaAfter.toFixed(3)}.`,
    evidence,
    projectedImpact: "Balance acuity-weighted workload while preserving assignment safety.",
    requiresSecondSigner: false,
    assignmentMoves: result.report.moves,
    effects: result.report.moves.map(
      (move) => `Reassign ${move.bed} from ${move.from} to ${move.to} (simulated write-back)`,
    ),
  };
}

export function sense(state: UnitStateSnapshot): AgentOutput {
  const output: AgentOutput = { proposals: [], decisions: [] };
  const escalated = state.patients.find((patient) => patient.status === "escalated");
  if (!escalated) return output;
  const validExists = state.proposals.some(
    (proposal) =>
      proposal.agent === "staffing" &&
      proposal.kind === "rebalance-assignments" &&
      proposal.patientId === escalated.id,
  );
  const unconstrainedExists = state.proposals.some(
    (proposal) =>
      proposal.agent === "staffing" &&
      proposal.kind === "rebalance-assignments" &&
      proposal.patientId === undefined,
  );
  if (validExists && unconstrainedExists) return output;

  const constrained = solveStaffing(state, true);
  const unconstrained = solveStaffing(state, false);
  if (!validExists) {
    output.proposals.push(
      planProposal(state, constrained, "Policy-compliant acuity rebalance", escalated.id),
    );
    output.decisions.push({
      agent: "staffing",
      evidence: [{ kind: "assignment", ref: `${constrained.report.handoffs} proposed handoffs` }],
      rule: `staffing-escalation:${escalated.id}`,
      summary: "Constrained staffing solver completed after a patient escalation.",
    });
  }
  const differs = state.patients.some(
    (patient) => constrained.assignment[patient.id] !== unconstrained.assignment[patient.id],
  );
  if (differs && !unconstrainedExists) {
    output.proposals.push(
      planProposal(state, unconstrained, "Unconstrained load optimum (for gate evaluation)"),
    );
  }
  return output;
}
