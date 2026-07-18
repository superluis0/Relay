import { readFileSync } from "node:fs";
import { join } from "node:path";

import type {
  Commitment,
  HuddlePlan,
  PatientLive,
  SbarDraft,
} from "@relay/shared";

import { anthropicGenerator, model, type JsonSchema, type LanguageGenerator } from "./client";
import { findRelayRoot } from "./env";

const COMMITMENT_KINDS = [
  "monitoring",
  "intervention",
  "communication",
  "safety",
  "med-review",
  "dietary",
] as const;
const COMMITMENT_OWNERS = [
  "nursing",
  "pharmacy",
  "provider",
  "dietary",
  "case-management",
  "transport",
] as const;
const COMMITMENT_STATUSES = ["active", "due", "overdue", "done", "escalated"] as const;
const SPEAKERS = ["DR", "PT", "NURSE", "FAMILY"] as const;
const PROVENANCE = ["dataset", "derived", "synthetic"] as const;

export const EXTRACTION_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    commitments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          patientId: { type: "string" },
          quote: { type: "string" },
          speaker: { type: "string", enum: SPEAKERS },
          kind: { type: "string", enum: COMMITMENT_KINDS },
          description: { type: "string" },
          owner: { type: "string", enum: COMMITMENT_OWNERS },
          schedule: { type: "string" },
          trigger: { type: "string" },
          status: { type: "string", enum: COMMITMENT_STATUSES },
          provenance: { type: "string", enum: PROVENANCE },
          sourceRef: { type: "string" },
        },
        required: [
          "id",
          "patientId",
          "quote",
          "speaker",
          "kind",
          "description",
          "owner",
          "schedule",
          "trigger",
          "status",
          "provenance",
          "sourceRef",
        ],
      },
    },
  },
  required: ["commitments"],
};

const SBAR_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    situation: { type: "string" },
    background: { type: "string" },
    assessment: { type: "string" },
    recommendation: { type: "string" },
  },
  required: ["situation", "background", "assessment", "recommendation"],
};

interface HuddleCache {
  source: "prewarmed";
  narrative: string;
}

interface ExtractionCache {
  patientId: string;
  commitments: Commitment[];
}

export interface NarrativeResult {
  narrative: string;
  narrativeSource: "live" | "prewarmed";
}

export interface ExtractionResult {
  source: "live" | "prewarmed";
  commitments: Commitment[];
}

function loadCache<T>(name: string): T | undefined {
  try {
    return JSON.parse(readFileSync(join(findRelayRoot(), "data", "cache", name), "utf8")) as T;
  } catch {
    return undefined;
  }
}

function stringField(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== "object" || !(key in value)) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" ? field : undefined;
}

function isOneOf<T extends string>(value: unknown, choices: readonly T[]): value is T {
  return typeof value === "string" && choices.includes(value as T);
}

function commitmentFrom(value: unknown, patientId: string, transcript: string): Commitment | undefined {
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  const id = stringField(item, "id");
  const quote = stringField(item, "quote");
  const description = stringField(item, "description");
  if (
    !id ||
    !quote ||
    !description ||
    !isOneOf(item.speaker, SPEAKERS) ||
    !isOneOf(item.kind, COMMITMENT_KINDS) ||
    !isOneOf(item.owner, COMMITMENT_OWNERS) ||
    !isOneOf(item.provenance, PROVENANCE)
  ) {
    return undefined;
  }
  const status = stringField(item, "status");
  const commitment: Commitment = {
    id,
    patientId,
    quote,
    speaker: item.speaker,
    kind: item.kind,
    description,
    owner: item.owner,
    status: status && isOneOf(status, COMMITMENT_STATUSES) ? status : "active",
    provenance: item.provenance,
  };
  for (const key of ["schedule", "trigger", "sourceRef"] as const) {
    const field = stringField(item, key);
    if (field) commitment[key] = field;
  }
  // trigger is decision-bearing; the workflow agent uses it for determinism.
  // Validate that at least one substantial (≥5 char) word from the trigger appears in the transcript.
  // schedule is the extractor's temporal interpretation (e.g., "every morning" → "daily-0600"); downstream effects pass both the deterministic gate and charge-RN approval.
  if (commitment.trigger) {
    const triggerWords = commitment.trigger.match(/\b[a-z0-9]+\b/gi) ?? [];
    const normalizedTranscript = transcript.toLowerCase();
    const grounded = triggerWords
      .filter((word) => word.length >= 5)
      .some((word) => normalizedTranscript.includes(word.toLowerCase()));
    if (!grounded) delete commitment.trigger;
  }
  return commitment;
}

export class LanguageService {
  private readonly huddleCache = loadCache<HuddleCache>("huddle-narrative.json");
  private readonly sbarCache = loadCache<SbarDraft>("sbar-hero.json");
  private readonly extractionCache = loadCache<ExtractionCache>("extraction-hero.json");

  constructor(private readonly generator: LanguageGenerator = anthropicGenerator) {}

  status(): { available: boolean; model: string } {
    return {
      available: this.generator.isAvailable(),
      model: model(),
    };
  }

  heroPatientId(): string | undefined {
    return this.extractionCache?.patientId;
  }

  getHuddleNarrative(_plan: HuddlePlan, _census: PatientLive[]): NarrativeResult {
    return {
      narrative: this.huddleCache?.narrative ?? "",
      narrativeSource: "prewarmed",
    };
  }

  async generateHuddleNarrativeLive(
    plan: HuddlePlan,
    census: PatientLive[],
  ): Promise<NarrativeResult> {
    const cached = this.getHuddleNarrative(plan, census);
    if (!this.generator.isAvailable()) return cached;
    const summary = census.map((patient) => ({
      patientId: patient.id,
      bed: patient.bed,
      name: patient.name,
      oneLiner: `${patient.admitReason.value}; ${patient.status}; EWS ${patient.ews}; ${patient.dischargeBarriers.length} discharge barriers`,
    }));
    try {
      const narrative = await this.generator.generateText(
        "Write a charge-nurse shift-huddle narration in a natural spoken register. Use only facts present in the supplied JSON: plan items, staffing report, and census one-liners. Do not diagnose or prescribe. Aim for about 45 seconds when read aloud. Return only the narration.",
        JSON.stringify({ plan, census: summary }),
      );
      return narrative ? { narrative, narrativeSource: "live" } : cached;
    } catch {
      return cached;
    }
  }

  getSbar(hero: PatientLive): SbarDraft | undefined {
    if (hero.id !== this.extractionCache?.patientId || !this.sbarCache) return undefined;
    return { ...this.sbarCache, source: "prewarmed" };
  }

  async generateSbarLive(hero: PatientLive, commitments: Commitment[]): Promise<SbarDraft> {
    const cached = this.getSbar(hero);
    if (!this.generator.isAvailable() || !cached) return cached ?? this.basicSbar(hero);
    try {
      const output = await this.generator.generateStructured<Record<string, unknown>>(
        "Write an SBAR handoff for a rapid-response team in a nursing voice. Ground every statement only in the supplied PatientLive JSON and verbatim commitment quotes. Do not add diagnoses or prescriptions. Return the four requested JSON fields.",
        JSON.stringify({ patient: hero, commitmentQuotes: commitments.map(({ quote }) => quote) }),
        SBAR_SCHEMA,
      );
      const situation = stringField(output, "situation");
      const background = stringField(output, "background");
      const assessment = stringField(output, "assessment");
      const recommendation = stringField(output, "recommendation");
      if (!situation || !background || !assessment || !recommendation) return cached;
      return { situation, background, assessment, recommendation, source: "live" };
    } catch {
      return cached;
    }
  }

  async extractCommitmentsLive(transcript: string, patientId: string): Promise<ExtractionResult> {
    const cached: ExtractionResult = {
      source: "prewarmed",
      commitments: structuredClone(this.extractionCache?.commitments ?? []),
    };
    if (!this.generator.isAvailable()) return cached;
    try {
      const output = await this.generator.generateStructured<{ commitments?: unknown[] }>(
        "Extract only high-confidence promises or commitments that a nursing unit must track from this admission conversation. Every item must include a verbatim quote that is an exact substring of the transcript, plus the accountable owner, kind, and schedule. Use the supplied patient ID. Return only the requested JSON object.",
        JSON.stringify({ patientId, transcript }),
        EXTRACTION_SCHEMA,
        // A full commitment set with verbatim quotes overflows the default output
        // ceiling, truncating the structured JSON mid-stream; give it real headroom.
        { maxTokens: 4096, timeoutMs: 60_000 },
      );
      const commitments = (Array.isArray(output.commitments) ? output.commitments : [])
        .map((item) => commitmentFrom(item, patientId, transcript))
        .filter((item): item is Commitment => Boolean(item && transcript.includes(item.quote)));
      return { source: "live", commitments };
    } catch {
      return cached;
    }
  }

  private basicSbar(hero: PatientLive): SbarDraft {
    const vital = hero.currentVitals;
    return {
      situation: `${hero.name} in ${hero.bed}: EWS ${hero.ews}; HR ${vital.hr}, RR ${vital.rr}, SpO2 ${vital.spo2}%, BP ${vital.sbp}/${vital.dbp}.`,
      background: `Admitted for ${hero.admitReason.value}.`,
      assessment: `Current status is ${hero.status}; recent observations are available in the unit record.`,
      recommendation: "Rapid-response bedside evaluation.",
      source: "prewarmed",
    };
  }
}

export const languageService = new LanguageService();

export function getHuddleNarrative(plan: HuddlePlan, census: PatientLive[]): NarrativeResult {
  return languageService.getHuddleNarrative(plan, census);
}

export function generateHuddleNarrativeLive(
  plan: HuddlePlan,
  census: PatientLive[],
): Promise<NarrativeResult> {
  return languageService.generateHuddleNarrativeLive(plan, census);
}

export function getSbar(hero: PatientLive): SbarDraft | undefined {
  return languageService.getSbar(hero);
}

export function generateSbarLive(
  hero: PatientLive,
  commitments: Commitment[],
): Promise<SbarDraft> {
  return languageService.generateSbarLive(hero, commitments);
}

export function extractCommitmentsLive(
  transcript: string,
  patientId: string,
): Promise<ExtractionResult> {
  return languageService.extractCommitmentsLive(transcript, patientId);
}
