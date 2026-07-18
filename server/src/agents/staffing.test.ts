import { describe, expect, it } from "vitest";

import { createRuntime } from "../runtime";
import { assignmentViolations, solveStaffing } from "./staffing";

describe("staffing solver", () => {
  it("produces a safe, non-worsening, deterministic fixture plan", () => {
    const state = createRuntime().state();
    const first = solveStaffing(state, true);
    const second = solveStaffing(state, true);
    expect(assignmentViolations(state, first.assignment)).toEqual({ ratio: 0, drip: 0 });
    expect(first.report.sigmaAfter).toBeLessThanOrEqual(first.report.sigmaBefore);
    expect(second).toEqual(first);
  });
});
