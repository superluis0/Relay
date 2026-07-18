import { describe, expect, it } from "vitest";

import { ALARM_EWS_THRESHOLD } from "../agents/surveillance";
import { createRuntime } from "../runtime";

describe("emergent reactive behavior", () => {
  it("detects decline before threshold and coordinates an approved escalation", () => {
    const runtime = createRuntime();
    runtime.seek("early-decline");
    let state = runtime.state();
    const hero = state.patients.find((patient) => patient.bed === "B7")!;
    const surveillanceDecisions = state.decisions.filter(
      (decision) => decision.agent === "surveillance",
    );
    expect(surveillanceDecisions).toHaveLength(1);
    expect(surveillanceDecisions[0].rule).toMatch(/^trend-watch:/);
    expect(surveillanceDecisions[0].summary).toMatch(/^Trend watch for bed B7:/);
    expect(hero.ews).toBeLessThan(ALARM_EWS_THRESHOLD);
    expect(state.proposals.some((proposal) => proposal.kind === "escalate-rapid-response")).toBe(
      false,
    );

    runtime.seek("critical");
    state = runtime.state();
    const escalations = state.proposals.filter(
      (proposal) => proposal.kind === "escalate-rapid-response" && proposal.status === "pending",
    );
    expect(escalations).toHaveLength(1);
    const holds = state.proposals.filter(
      (proposal) => proposal.kind === "hold-med-pending-review" && proposal.status === "pending",
    );
    expect(holds).toHaveLength(1);
    expect(holds[0].evidence.some((evidence) => evidence.kind === "commitment")).toBe(true);
    expect(
      holds[0].evidence.some(
        (evidence) => evidence.kind === "lab" && /2\.6628.*2\.8114/.test(evidence.ref),
      ),
    ).toBe(true);

    runtime.engine.approve(escalations[0].id, "charge-rn");
    state = runtime.state();
    expect(state.sbar).toBeDefined();
    expect(
      state.audit.some(
        (entry) => entry.action === "page-role" && /paged/i.test(entry.writeBack ?? ""),
      ),
    ).toBe(true);
    expect(
      state.proposals.some(
        (proposal) =>
          proposal.kind === "rebalance-assignments" &&
          proposal.status === "pending" &&
          proposal.title === "Policy-compliant acuity rebalance",
      ),
    ).toBe(true);
    const blocked = state.proposals.find(
      (proposal) =>
        proposal.kind === "rebalance-assignments" &&
        proposal.status === "blocked" &&
        proposal.title === "Unconstrained load optimum (for gate evaluation)",
    );
    expect(blocked?.blockedReason).toMatch(/invariant/i);
    expect(state.patients.find((patient) => patient.bed === "B7")?.status).toBe("escalated");

    const validRebalance = state.proposals.find(
      (proposal) =>
        proposal.title === "Policy-compliant acuity rebalance" && proposal.status === "pending",
    )!;
    runtime.engine.approve(validRebalance.id, "charge-rn");
    state = runtime.state();
    expect(state.patients.find((patient) => patient.bed === "B8")?.nurseId).toBe("n1");
    expect(
      state.audit.some(
        (entry) => entry.proposalId === validRebalance.id && /Reassign B8/.test(entry.writeBack ?? ""),
      ),
    ).toBe(true);
  });
});
