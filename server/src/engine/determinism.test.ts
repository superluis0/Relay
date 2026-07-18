import { describe, expect, it } from "vitest";

import { createRuntime } from "../runtime";

function replayProjection() {
  const runtime = createRuntime();
  runtime.seek("debrief");
  const state = runtime.state();
  return {
    decisions: state.decisions.map(({ id, agent, simTime, evidence, rule, summary, proposalId }) => ({
      id,
      agent,
      simTime,
      evidence,
      rule,
      summary,
      proposalId,
    })),
    proposals: state.proposals.map(
      ({
        id,
        agent,
        kind,
        tier,
        patientId,
        title,
        detail,
        evidence,
        projectedImpact,
        status,
        blockedReason,
        requiresSecondSigner,
        createdSimTime,
        decidedSimTime,
        decidedBy,
        effects,
      }) => ({
        id,
        agent,
        kind,
        tier,
        patientId,
        title,
        detail,
        evidence,
        projectedImpact,
        status,
        blockedReason,
        requiresSecondSigner,
        createdSimTime,
        decidedSimTime,
        decidedBy,
        effects,
      }),
    ),
  };
}

describe("replay determinism", () => {
  it("produces identical decision and proposal sequences", () => {
    expect(replayProjection()).toEqual(replayProjection());
  });
});
