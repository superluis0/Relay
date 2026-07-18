import { describe, expect, it } from "vitest";

import { createRuntime } from "../runtime";
import { calculateEws, calculateTrend, sense } from "./surveillance";

const baseline = {
  t: "2026-01-15T07:00:00.000Z",
  hr: 90,
  rr: 16,
  temp: 37,
  spo2: 96,
  sbp: 120,
  dbp: 70,
  supplementalO2: false,
};

describe("partial early-warning score", () => {
  it("honors SpO2 band edges", () => {
    expect(calculateEws({ ...baseline, spo2: 91 })).toBe(3);
    expect(calculateEws({ ...baseline, spo2: 92 })).toBe(2);
  });

  it("honors heart-rate band edges", () => {
    expect(calculateEws({ ...baseline, hr: 90 })).toBe(0);
    expect(calculateEws({ ...baseline, hr: 91 })).toBe(1);
  });

  it("adds two points for supplemental oxygen", () => {
    expect(calculateEws({ ...baseline, supplementalO2: true })).toBe(
      calculateEws(baseline) + 2,
    );
  });
});

describe("surveillance trend gating", () => {
  it("requires six samples spanning at least 90 sim-minutes", () => {
    const runtime = createRuntime();
    runtime.seek("early-decline");
    const state = runtime.state();
    const hero = state.patients.find((patient) => patient.bed === "B7")!;
    const sixSamples = hero.recentVitals.slice(0, 6);

    expect(calculateTrend({ ...hero, recentVitals: sixSamples }, state.scenario.simTime)).toBe(
      undefined,
    );

    const firstTime = Date.parse(sixSamples[0].t);
    const samplesSpanning90Minutes = sixSamples.map((sample, index) =>
      index === sixSamples.length - 1
        ? { ...sample, t: new Date(firstTime + 90 * 60_000).toISOString() }
        : sample,
    );
    expect(
      calculateTrend(
        { ...hero, recentVitals: samplesSpanning90Minutes },
        state.scenario.simTime,
      ),
    ).toBeDefined();
  });

  it("does not alert on flat baseline vitals with cosmetic jitter", () => {
    const runtime = createRuntime();
    runtime.seek("critical");
    const state = runtime.state();
    const flatPatient = state.patients.find((patient) => patient.bed === "B2")!;
    const spanMinutes =
      (Date.parse(flatPatient.recentVitals.at(-1)!.t) -
        Date.parse(flatPatient.recentVitals[0].t)) /
      60_000;

    expect(flatPatient.recentVitals).toHaveLength(16);
    expect(spanMinutes).toBe(225);

    const output = sense({
      ...state,
      patients: [flatPatient],
      proposals: [],
      decisions: [],
      alerts: [],
    });

    expect(output.decisions).toHaveLength(0);
    expect(output.proposals).toHaveLength(0);
    expect(output.alerts).toHaveLength(0);
    expect(output.patientStatuses).toHaveLength(0);
  });

  it("requires EWS 4 and suppresses repeat watch crossings", () => {
    const runtime = createRuntime();
    runtime.seek("early-decline");
    const state = runtime.state();
    const hero = state.patients.find((patient) => patient.bed === "B7")!;

    const lowEwsOutput = sense({
      ...state,
      patients: [{ ...hero, ews: 3, status: "stable" }],
      proposals: [],
      decisions: [],
      alerts: [],
    });
    expect(lowEwsOutput.decisions).toHaveLength(0);
    expect(lowEwsOutput.alerts).toHaveLength(0);

    expect(hero.status).toBe("watch");
    const repeatedWatchOutput = sense({
      ...state,
      patients: [hero],
      proposals: [],
      decisions: [],
      alerts: [],
    });
    expect(repeatedWatchOutput.decisions).toHaveLength(0);
    expect(repeatedWatchOutput.proposals).toHaveLength(0);
    expect(repeatedWatchOutput.patientStatuses).toHaveLength(0);
    expect(repeatedWatchOutput.alerts).toEqual([
      expect.objectContaining({ patientId: hero.id, suppressed: true }),
    ]);
  });
});
