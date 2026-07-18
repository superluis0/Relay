import { describe, expect, it } from "vitest";

import type { ProposalDraft } from "../agents/types";
import { createRuntime } from "../runtime";
import { RuntimeHttpError } from "./engine";
import { evaluateGate } from "./gate";

function staffingDraft(assignmentMoves: ProposalDraft["assignmentMoves"]): ProposalDraft {
  return {
    agent: "staffing",
    kind: "rebalance-assignments",
    title: "Assignment evaluation",
    detail: "Evaluate a computed assignment plan.",
    evidence: [],
    projectedImpact: "Evaluate workload balance.",
    assignmentMoves,
  };
}

describe("policy gate", () => {
  it("blocks an over-ratio assignment", () => {
    const state = createRuntime().state();
    const moves = state.patients
      .filter((patient) => patient.nurseId !== "n4")
      .map((patient) => ({ bed: patient.bed, from: patient.nurseId, to: "n4" }));
    const result = evaluateGate(staffingDraft(moves), state);
    expect(result.status).toBe("blocked");
    expect(result.blockedReason).toMatch(/ratio-cap/i);
  });

  it("blocks a drip-certification violation", () => {
    const state = createRuntime().state();
    const dripPatient = state.patients.find((patient) => patient.requiresDripCert)!;
    const result = evaluateGate(
      staffingDraft([{ bed: dripPatient.bed, from: dripPatient.nurseId, to: "n2" }]),
      state,
    );
    expect(result.status).toBe("blocked");
    expect(result.blockedReason).toMatch(/drip-certification/i);
  });

  it("refuses approval of a blocked proposal with conflict status", () => {
    const runtime = createRuntime();
    const state = runtime.state();
    const moves = state.patients
      .filter((patient) => patient.nurseId !== "n4")
      .map((patient) => ({ bed: patient.bed, from: patient.nurseId, to: "n4" }));
    const proposal = runtime.engine.submitProposal(staffingDraft(moves));
    expect(proposal?.status).toBe("blocked");
    try {
      runtime.engine.approve(proposal!.id, "charge-rn");
      throw new Error("Expected approval to be refused.");
    } catch (error) {
      expect(error).toBeInstanceOf(RuntimeHttpError);
      expect((error as RuntimeHttpError).status).toBe(409);
    }
  });
});
