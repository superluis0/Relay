import { describe, expect, it } from "vitest";

import type { Commitment, HuddlePlan } from "@relay/shared";

import { buildHuddle } from "../agents/orchestrator";
import { createRuntime } from "../runtime";
import type { JsonSchema, LanguageGenerator } from "./client";
import { LanguageService } from "./service";

class FakeGenerator implements LanguageGenerator {
  constructor(
    private readonly available: boolean,
    private readonly structured: unknown = {},
  ) {}

  isAvailable(): boolean {
    return this.available;
  }

  async generateText(_system: string, _user: string): Promise<string> {
    return "live text";
  }

  async generateStructured<T>(
    _system: string,
    _user: string,
    _schema: JsonSchema,
  ): Promise<T> {
    return this.structured as T;
  }
}

function commitment(id: string, quote: string): Commitment {
  return {
    id,
    patientId: "ignored-by-service",
    quote,
    speaker: "NURSE",
    kind: "communication",
    description: "Call the family tomorrow.",
    owner: "nursing",
    schedule: "tomorrow",
    trigger: "",
    status: "active",
    provenance: "derived",
    sourceRef: "transcript",
  };
}

describe("language service", () => {
  it("falls back to the prewarmed huddle narrative when live generation is unavailable", async () => {
    const state = createRuntime().state();
    const plan: HuddlePlan = buildHuddle(state);
    const service = new LanguageService(new FakeGenerator(false));

    const result = await service.generateHuddleNarrativeLive(plan, state.patients);

    expect(result.narrativeSource).toBe("prewarmed");
    expect(result.narrative).toMatch(/^Good morning, 4 West\./);
  });

  it("drops extracted commitments whose quotes are not transcript substrings", async () => {
    const transcript = "NURSE: We will call your family tomorrow.";
    const service = new LanguageService(
      new FakeGenerator(true, {
        commitments: [
          commitment("grounded", "We will call your family tomorrow."),
          commitment("ungrounded", "We will arrange transport tomorrow."),
        ],
      }),
    );

    const result = await service.extractCommitmentsLive(transcript, "patient-1");

    expect(result.source).toBe("live");
    expect(result.commitments.map(({ id }) => id)).toEqual(["grounded"]);
    expect(result.commitments[0].patientId).toBe("patient-1");
  });

  it("returns a live empty result when extraction finds no grounded commitments", async () => {
    const service = new LanguageService(new FakeGenerator(true, { commitments: [] }));

    const result = await service.extractCommitmentsLive("NURSE: We will follow up.", "patient-1");

    expect(result.source).toBe("live");
    expect(result.commitments).toHaveLength(0);
  });

  it("defaults an invalid extracted status to active", async () => {
    const transcript = "NURSE: We will call your family tomorrow.";
    const extracted = {
      ...commitment("invalid-status", "We will call your family tomorrow."),
      status: "unknown",
    };
    const service = new LanguageService(
      new FakeGenerator(true, { commitments: [extracted] }),
    );

    const result = await service.extractCommitmentsLive(transcript, "patient-1");

    expect(result.commitments).toHaveLength(1);
    expect(result.commitments[0].status).toBe("active");
  });

  it("strips ungrounded triggers and retains grounded triggers", async () => {
    const transcript =
      "NURSE: We will watch for fever. We will call your family tomorrow.";
    const ungrounded = {
      ...commitment("ungrounded-trigger", "We will call your family tomorrow."),
      trigger: "some obscure xyz",
    };
    const grounded = {
      ...commitment("grounded-trigger", "We will watch for fever"),
      trigger: "fever monitoring",
    };
    const service = new LanguageService(
      new FakeGenerator(true, { commitments: [ungrounded, grounded] }),
    );

    const result = await service.extractCommitmentsLive(transcript, "patient-1");

    expect(result.commitments).toHaveLength(2);
    expect(result.commitments[0]).not.toHaveProperty("trigger");
    expect(result.commitments[1].trigger).toBe("fever monitoring");
  });
});
