import { describe, expect, it } from "vitest";

import { languageService } from "../llm/service";
import { createRuntime } from "../runtime";

describe("live intake", () => {
  it("admits a patient to a free bed with the least-loaded eligible nurse", () => {
    const runtime = createRuntime();
    const before = runtime.state();
    const loadsBefore = new Map(
      before.nurses.map((nurse) => [
        nurse.id,
        before.patients
          .filter((patient) => patient.nurseId === nurse.id)
          .reduce((sum, patient) => sum + patient.acuity, 0),
      ]),
    );
    const lightest = [...loadsBefore.entries()].sort(
      (a, b) => a[1] - b[1] || a[0].localeCompare(b[0]),
    )[0]![0];

    const after = runtime.engine.admitPatient({
      name: "Case Series Nine",
      age: 61,
      sex: "male",
      admitReason: "Community-acquired pneumonia — observation",
      acuity: 3,
    });

    expect(after.patients).toHaveLength(before.patients.length + 1);
    const admitted = after.patients.find((patient) => patient.name === "Case Series Nine")!;
    expect(admitted.bed).toBe("B9");
    expect(admitted.nurseId).toBe(lightest);
    expect(admitted.ews).toBeGreaterThanOrEqual(0);
    expect(after.audit.some((entry) => entry.actor === "intake")).toBe(true);
  });

  it("reacts to pushed vitals on an admitted patient through the normal agent path", () => {
    const runtime = createRuntime();
    const after = runtime.engine.admitPatient({
      name: "Case Series Ten",
      age: 70,
      sex: "female",
      admitReason: "Sepsis watch",
      acuity: 3,
    });
    const admitted = after.patients.find((patient) => patient.name === "Case Series Ten")!;
    const sample = {
      t: after.scenario.simTime,
      hr: 128,
      rr: 27,
      temp: 39.2,
      spo2: 88,
      sbp: 92,
      dbp: 55,
      supplementalO2: true,
    };
    const next = runtime.engine.ingest({
      simTime: after.scenario.simTime,
      vitals: [{ patientId: admitted.id, sample }],
    });
    const updated = next.patients.find((patient) => patient.id === admitted.id)!;
    expect(updated.currentVitals.hr).toBe(128);
    expect(updated.ews).toBeGreaterThan(admitted.ews);
    expect(updated.recentVitals.length).toBeGreaterThanOrEqual(2);
  });

  it("drafts a deterministic SBAR for any patient", () => {
    const runtime = createRuntime();
    const state = runtime.state();
    const patient = state.patients.find((candidate) => candidate.bed === "B3")!;
    const sbar = languageService.draftSbarFor(patient, []);
    expect(sbar.source).toBe("prewarmed");
    expect(sbar.situation).toContain(patient.name);
    expect(sbar.situation).toContain(patient.bed);
    expect(sbar.background).toContain(patient.admitReason.value);
    expect(sbar.recommendation.length).toBeGreaterThan(10);
  });
});
