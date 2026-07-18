/**
 * Scenario Replay is the only scenario-aware layer. In production this layer is
 * replaced by an EHR/device ingestion adapter; nothing else changes.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type {
  ChapterId,
  Commitment,
  LabSample,
  UnitFixture,
  VitalsSample,
} from "@relay/shared";

import { NightingaleEngine, RuntimeHttpError } from "../engine/engine";

const SIM_DATE = "2026-01-15";
const START_MINUTE = 7 * 60;
const END_MINUTE = 15 * 60;

const BOOKMARK_MINUTES: { label: ChapterId; minute: number }[] = [
  { label: "baseline", minute: 7 * 60 },
  { label: "huddle", minute: 7 * 60 + 30 },
  { label: "early-decline", minute: 10 * 60 },
  { label: "critical", minute: 12 * 60 + 30 },
  { label: "escalation", minute: 12 * 60 + 45 },
  { label: "cascade", minute: 13 * 60 + 30 },
  { label: "debrief", minute: 15 * 60 },
];

const AMPLITUDE = { hr: 1.5, rr: 0.6, temp: 0.08, spo2: 0.6, sbp: 2, dbp: 1.5 };

function simTime(minute: number): string {
  const hours = Math.floor(minute / 60)
    .toString()
    .padStart(2, "0");
  const minutes = (minute % 60).toString().padStart(2, "0");
  return `${SIM_DATE}T${hours}:${minutes}:00.000Z`;
}

function minuteFromTime(value: string): number {
  const date = new Date(value);
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function roundVitals(vitals: Omit<VitalsSample, "t" | "supplementalO2">): Omit<VitalsSample, "t" | "supplementalO2"> {
  return {
    hr: Math.round(vitals.hr),
    rr: Math.round(vitals.rr),
    temp: Math.round(vitals.temp * 10) / 10,
    spo2: Math.round(vitals.spo2),
    sbp: Math.round(vitals.sbp),
    dbp: Math.round(vitals.dbp),
  };
}

function interpolate(left: number, right: number, fraction: number): number {
  return left + (right - left) * fraction;
}

export interface LoadedScenario {
  fixture: UnitFixture;
  commitments: Commitment[];
}

export function loadScenario(): LoadedScenario {
  const unitPath = fileURLToPath(new URL("../../../data/processed/unit.json", import.meta.url));
  const commitmentPath = fileURLToPath(
    new URL("../../../data/cache/extraction-hero.json", import.meta.url),
  );
  const fixture = JSON.parse(readFileSync(unitPath, "utf8")) as UnitFixture;
  const extraction = JSON.parse(readFileSync(commitmentPath, "utf8")) as {
    commitments: Commitment[];
  };
  return { fixture, commitments: extraction.commitments };
}

export function scenarioBookmarks(): { label: ChapterId; simTime: string }[] {
  return BOOKMARK_MINUTES.map((bookmark) => ({
    label: bookmark.label,
    simTime: simTime(bookmark.minute),
  }));
}

export class ScenarioInjector {
  private timer: NodeJS.Timeout | undefined;
  private injectedLabKeys = new Set<string>();

  constructor(
    private readonly engine: NightingaleEngine,
    private readonly fixture: UnitFixture,
  ) {}

  initialize(): void {
    this.injectAt(START_MINUTE);
  }

  private heroVitals(minute: number): VitalsSample {
    let segment = BOOKMARK_MINUTES.findIndex((bookmark) => bookmark.minute >= minute);
    if (segment <= 0) segment = 1;
    if (segment >= BOOKMARK_MINUTES.length) segment = BOOKMARK_MINUTES.length - 1;
    const leftBookmark = BOOKMARK_MINUTES[segment - 1];
    const rightBookmark = BOOKMARK_MINUTES[segment];
    const left = this.fixture.heroTimeline[segment - 1].vitals;
    const right = this.fixture.heroTimeline[segment].vitals;
    const fraction =
      rightBookmark.minute === leftBookmark.minute
        ? 0
        : (minute - leftBookmark.minute) / (rightBookmark.minute - leftBookmark.minute);
    const index = (minute - START_MINUTE) / 15;
    const jitter = Math.sin(index * 2.399);
    const values = roundVitals({
      hr: interpolate(left.hr, right.hr, fraction) + jitter * AMPLITUDE.hr,
      rr: interpolate(left.rr, right.rr, fraction) + jitter * AMPLITUDE.rr,
      temp: interpolate(left.temp, right.temp, fraction) + jitter * AMPLITUDE.temp,
      spo2: interpolate(left.spo2, right.spo2, fraction) + jitter * AMPLITUDE.spo2,
      sbp: interpolate(left.sbp, right.sbp, fraction) + jitter * AMPLITUDE.sbp,
      dbp: interpolate(left.dbp, right.dbp, fraction) + jitter * AMPLITUDE.dbp,
    });
    return { t: simTime(minute), ...values, supplementalO2: true };
  }

  private flatVitals(minute: number, patientIndex: number): VitalsSample {
    const baseline = this.fixture.patients[patientIndex].baselineVitals;
    const bedIndex = Number.parseInt(this.fixture.patients[patientIndex].bed.replace(/\D/g, ""), 10);
    const index = (minute - START_MINUTE) / 15;
    const jitter = Math.sin((index + bedIndex) * 2.399);
    const values = roundVitals({
      hr: baseline.hr + jitter * AMPLITUDE.hr,
      rr: baseline.rr + jitter * AMPLITUDE.rr,
      temp: baseline.temp + jitter * AMPLITUDE.temp,
      spo2: baseline.spo2 + jitter * AMPLITUDE.spo2,
      sbp: baseline.sbp + jitter * AMPLITUDE.sbp,
      dbp: baseline.dbp + jitter * AMPLITUDE.dbp,
    });
    return { t: simTime(minute), ...values, supplementalO2: baseline.supplementalO2 };
  }

  private labsAt(minute: number): { patientId: string; samples: LabSample[] }[] {
    const schedules = [
      { eventMinute: 7 * 60 + 5, timestampMinute: 7 * 60 + 5, chapter: "baseline" as const },
      { eventMinute: 10 * 60 + 5, timestampMinute: 10 * 60 + 5, chapter: "early-decline" as const },
      // The critical observation is included in the critical bookmark batch and
      // retains its specified 12:35 observation timestamp.
      { eventMinute: 12 * 60 + 30, timestampMinute: 12 * 60 + 35, chapter: "critical" as const },
    ];
    const schedule = schedules.find((candidate) => candidate.eventMinute === minute);
    if (!schedule || this.injectedLabKeys.has(schedule.chapter)) return [];
    this.injectedLabKeys.add(schedule.chapter);
    const anchor = this.fixture.heroTimeline.find((candidate) => candidate.chapter === schedule.chapter);
    if (!anchor) return [];
    return [
      {
        patientId: this.fixture.heroPatientId,
        samples: anchor.labs.map((sample) => ({ ...sample, t: simTime(schedule.timestampMinute) })),
      },
    ];
  }

  private injectAt(minute: number): void {
    const vitals =
      minute % 15 === 0
        ? this.fixture.patients.map((patient, index) => ({
            patientId: patient.id,
            sample:
              patient.id === this.fixture.heroPatientId
                ? this.heroVitals(minute)
                : this.flatVitals(minute, index),
          }))
        : [];
    this.engine.ingest({ simTime: simTime(minute), vitals, labs: this.labsAt(minute) });
  }

  advance(minutes: number): void {
    if (!Number.isFinite(minutes) || minutes <= 0) {
      throw new RuntimeHttpError(400, "Minutes must be a positive number.");
    }
    const current = minuteFromTime(this.engine.state().scenario.simTime);
    const target = Math.min(END_MINUTE, current + minutes);
    const events = new Set<number>([target]);
    for (let minute = current + 1; minute <= target; minute += 1) {
      if (minute % 15 === 0 || minute === 7 * 60 + 5 || minute === 10 * 60 + 5 || minute === 12 * 60 + 30) {
        events.add(minute);
      }
    }
    for (const minute of [...events].sort((left, right) => left - right)) this.injectAt(minute);
    if (target >= END_MINUTE) this.pause();
  }

  seek(bookmark: ChapterId): void {
    const target = BOOKMARK_MINUTES.find((candidate) => candidate.label === bookmark);
    if (!target) throw new RuntimeHttpError(400, `Unknown bookmark: ${bookmark}.`);
    const current = minuteFromTime(this.engine.state().scenario.simTime);
    if (target.minute < current) {
      throw new RuntimeHttpError(400, "Cannot seek backward; reset the scenario first.");
    }
    this.pause();
    if (target.minute > current) this.advance(target.minute - current);
  }

  play(speed = 15): void {
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new RuntimeHttpError(400, "Speed must be a positive number.");
    }
    this.pause();
    this.engine.setPlaying(true, speed);
    this.timer = setInterval(() => this.advance(speed), 1_000);
  }

  pause(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.engine.setPlaying(false);
  }
}
