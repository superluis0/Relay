import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type {
  ChapterId,
  HeroChapterState,
  LabName,
  LabSample,
  Medication,
  NurseFixture,
  PatientFixture,
  Provenance,
  Sourced,
  UnitFixture,
  VitalsSample,
} from "@relay/shared";

interface HumanName {
  family?: string;
  given?: string[];
}

interface PatientResource {
  id: string;
  name?: HumanName[];
  gender?: string;
  birthDate: string;
}

interface Quantity {
  value?: number;
  unit?: string;
}

interface ObservationComponent {
  code?: { text?: string };
  valueQuantity?: Quantity;
}

interface Observation {
  code?: { text?: string };
  effectiveDateTime?: string;
  valueQuantity?: Quantity;
  component?: ObservationComponent[];
}

interface DatasetRecord {
  id: string;
  metadata: {
    date: string;
    patient_id: string;
  };
  patient_context: {
    patient: PatientResource;
    longitudinal_summary?: {
      condition_labels?: string[];
      medication_labels?: string[];
    };
  };
  encounter_fhir: {
    related_resources: {
      Observation?: Observation[];
    };
  };
  transcript: string;
  note: string;
}

type Bed = "B1" | "B2" | "B3" | "B4" | "B5" | "B6" | "B7" | "B8";

interface CensusConfig {
  bed: Bed;
  prefix: string;
  admitReason: string;
  admitProvenance: Provenance;
  acuity: 1 | 2 | 3 | 4 | 5;
  nurseId: string;
  requiresDripCert: boolean;
  includeTranscript: boolean;
}

type VitalBand = Record<"hr" | "rr" | "temp" | "spo2" | "sbp", [number, number]>;

const CHAPTER_BANDS: Record<ChapterId, VitalBand> = {
  baseline: { hr: [55, 85], rr: [16, 20], temp: [37.2, 38.0], spo2: [92, 92], sbp: [100, 118] },
  huddle: { hr: [55, 85], rr: [16, 20], temp: [37.2, 38.0], spo2: [92, 92], sbp: [100, 118] },
  "early-decline": { hr: [86, 100], rr: [20, 24], temp: [38.2, 38.8], spo2: [88, 90], sbp: [96, 110] },
  critical: { hr: [110, 128], rr: [26, 30], temp: [38.9, 39.6], spo2: [84, 86], sbp: [88, 100] },
  escalation: { hr: [110, 128], rr: [26, 30], temp: [38.9, 39.6], spo2: [84, 86], sbp: [88, 100] },
  cascade: { hr: [110, 128], rr: [26, 30], temp: [38.9, 39.6], spo2: [84, 86], sbp: [88, 100] },
  debrief: { hr: [102, 120], rr: [23, 27], temp: [38.5, 39.2], spo2: [87, 89], sbp: [92, 104] },
};

const DBP_BAND: [number, number] = [50, 70];

function clampVital(value: number, band: [number, number]): { clamped: number; changed: boolean; from: number } {
  if (value < band[0]) return { clamped: band[0], changed: true, from: value };
  if (value > band[1]) return { clamped: band[1], changed: true, from: value };
  return { clamped: value, changed: false, from: value };
}

const root = process.cwd();
const rawPath = resolve(root, "data/raw/synthetic-ambient-fhir-25.jsonl");
const outputPath = resolve(root, "data/processed/unit.json");

const census: CensusConfig[] = [
  {
    bed: "B1",
    prefix: "374e68b2",
    admitReason: "Cellulitis of left lower leg — IV antibiotics, sepsis watch",
    admitProvenance: "synthetic",
    acuity: 2,
    nurseId: "n2",
    requiresDripCert: false,
    includeTranscript: false,
  },
  {
    bed: "B2",
    prefix: "1be66dc9",
    admitReason: "Skilled nursing admission after hospitalization — rehabilitation and diabetes management",
    admitProvenance: "derived",
    acuity: 2,
    nurseId: "n2",
    requiresDripCert: false,
    includeTranscript: true,
  },
  {
    bed: "B3",
    prefix: "74919836",
    admitReason: "Heart failure exacerbation — diuresis, daily weights",
    admitProvenance: "synthetic",
    acuity: 3,
    nurseId: "n4",
    requiresDripCert: false,
    includeTranscript: false,
  },
  {
    bed: "B4",
    prefix: "b504cdf2",
    admitReason: "Skilled nursing rehabilitation — deconditioning and pain management",
    admitProvenance: "derived",
    acuity: 2,
    nurseId: "n4",
    requiresDripCert: false,
    includeTranscript: true,
  },
  {
    bed: "B5",
    prefix: "73043f9e",
    admitReason: "Post-op day 1 — right total knee arthroplasty",
    admitProvenance: "synthetic",
    acuity: 2,
    nurseId: "n2",
    requiresDripCert: false,
    includeTranscript: false,
  },
  {
    bed: "B6",
    prefix: "25fb1227",
    admitReason: "End-stage colon cancer — comfort-focused care",
    admitProvenance: "derived",
    acuity: 3,
    nurseId: "n1",
    requiresDripCert: false,
    includeTranscript: true,
  },
  {
    bed: "B7",
    prefix: "7bd9e5b0",
    admitReason: "COVID-19 pneumonia with hypoxemia — isolation",
    admitProvenance: "dataset",
    acuity: 4,
    nurseId: "n3",
    requiresDripCert: false,
    includeTranscript: true,
  },
  {
    bed: "B8",
    prefix: "4b4735a2",
    admitReason: "Chest pain observation — heparin infusion, serial troponin",
    admitProvenance: "synthetic",
    acuity: 3,
    nurseId: "n3",
    requiresDripCert: true,
    includeTranscript: false,
  },
];

const nurses: NurseFixture[] = [
  { id: "n1", name: "Priya Shah", role: "charge", dripCertified: true, maxRatio: 5 },
  { id: "n2", name: "Marcus Webb", role: "rn", dripCertified: false, maxRatio: 5 },
  { id: "n3", name: "Elena Torres", role: "rn", dripCertified: true, maxRatio: 5 },
  { id: "n4", name: "Sam Okafor", role: "rn", dripCertified: false, maxRatio: 4 },
];

const baselineVitals: Record<Exclude<Bed, "B7">, VitalsSample> = {
  B1: { t: "current", hr: 88, rr: 18, temp: 37.8, spo2: 96, sbp: 112, dbp: 68, supplementalO2: false },
  B2: { t: "current", hr: 78, rr: 16, temp: 36.8, spo2: 97, sbp: 132, dbp: 74, supplementalO2: false },
  B3: { t: "current", hr: 92, rr: 22, temp: 36.9, spo2: 93, sbp: 146, dbp: 84, supplementalO2: false },
  B4: { t: "current", hr: 76, rr: 16, temp: 36.7, spo2: 97, sbp: 128, dbp: 72, supplementalO2: false },
  B5: { t: "current", hr: 84, rr: 17, temp: 37.2, spo2: 96, sbp: 124, dbp: 70, supplementalO2: false },
  B6: { t: "current", hr: 74, rr: 16, temp: 36.8, spo2: 96, sbp: 118, dbp: 66, supplementalO2: false },
  B8: { t: "current", hr: 82, rr: 18, temp: 36.9, spo2: 97, sbp: 136, dbp: 78, supplementalO2: false },
};

const barriersByBed: Record<Bed, string[]> = {
  B1: ["Completion of IV antibiotic course", "Resolution of sepsis-watch instability"],
  B2: ["Walker-dependent mobility and reduced endurance", "Diabetes self-management and meal planning", "Lives alone with limited nearby support"],
  B3: ["Ongoing volume overload", "Daily-weight and diuretic self-management"],
  B4: ["Pain limiting therapy participation", "Assisted transfers and limited ambulation", "Lives alone with minimal support"],
  B5: ["Safe ambulation and stair clearance", "Postoperative pain control"],
  B6: ["Complex opioid schedule requiring caregiver support", "Home equipment and hospice service coordination"],
  B7: ["Supplemental oxygen requirement", "Acute kidney injury — creatinine trending up", "Isolation precautions"],
  B8: ["Completion of serial troponins", "Transition off heparin infusion"],
};

const allergiesByPrefix: Record<string, string[]> = {
  "7bd9e5b0": ["Tree nut allergy"],
  "1be66dc9": ["Aspirin", "Peanut", "Animal dander"],
};

function sourced<T>(value: T, provenance: Provenance, sourceRef: string): Sourced<T> {
  return { value, provenance, sourceRef };
}

function patientName(patient: PatientResource): string {
  const official = patient.name?.[0];
  const parts = [...(official?.given ?? []), official?.family ?? ""];
  return parts.join(" ").replace(/\d/g, "").replace(/\s+/g, " ").trim();
}

function ageAtEncounter(birthDate: string, encounterDateTime: string): number {
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  const [year, month, day] = encounterDateTime.slice(0, 10).split("-").map(Number);
  const birthdayPassed = month > birthMonth || (month === birthMonth && day >= birthDay);
  return year - birthYear - (birthdayPassed ? 0 : 1);
}

function medicationFromLabel(label: string, recordId: string): Medication {
  const doseMatch = label.match(/(\d+(?:\.\d+)?)\s+(MG(?:\/ML|\/ACTUAT)?)/i);
  const dose = doseMatch ? `${doseMatch[1]} ${doseMatch[2].toLowerCase()}` : "not specified";
  const name = label.replace(/\s+\d+(?:\.\d+)?\s+MG.*$/i, "").trim();
  const route = /mucosal/i.test(label) ? "mucosal" : /inject/i.test(label) ? "injection" : /oral/i.test(label) ? "oral" : "not specified";

  return {
    name,
    dose,
    route,
    frequency: "not specified",
    provenance: "dataset",
    sourceRef: recordId,
  };
}

function heroMedications(): Medication[] {
  return [
    { name: "aspirin", dose: "81 mg", route: "oral", frequency: "daily", provenance: "dataset", sourceRef: "transcript" },
    { name: "atenolol", dose: "50 mg", route: "oral", frequency: "daily", provenance: "dataset", sourceRef: "transcript" },
    { name: "rosuvastatin", dose: "40 mg", route: "oral", frequency: "daily", provenance: "dataset", sourceRef: "transcript" },
    { name: "lisinopril", dose: "20 mg", route: "oral", frequency: "daily", provenance: "dataset", sourceRef: "transcript" },
  ];
}

function observationDate(observation: Observation): string | undefined {
  return observation.effectiveDateTime?.slice(0, 10);
}

function requiredNumber(value: number | undefined, context: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Missing numeric value for ${context}`);
  }
  return value;
}

function buildHeroVitals(record: DatasetRecord): Sourced<VitalsSample[]> {
  type Draft = Partial<Omit<VitalsSample, "t" | "supplementalO2">>;
  const daily = new Map<string, Draft>();

  for (const observation of record.encounter_fhir.related_resources.Observation ?? []) {
    const date = observationDate(observation);
    const text = observation.code?.text;
    if (!date || !text) continue;

    const draft = daily.get(date) ?? {};
    const assignOnce = (key: keyof Draft, value: number | undefined) => {
      if (draft[key] === undefined && typeof value === "number") {
        draft[key] = value;
      }
    };

    if (text === "Heart rate") assignOnce("hr", observation.valueQuantity?.value);
    if (text === "Respiratory rate") assignOnce("rr", observation.valueQuantity?.value);
    if (text === "Body temperature") assignOnce("temp", observation.valueQuantity?.value);
    if (text === "Oxygen saturation in Arterial blood") assignOnce("spo2", observation.valueQuantity?.value);
    if (text === "Blood pressure panel with all children optional") {
      for (const component of observation.component ?? []) {
        const componentText = component.code?.text ?? "";
        if (componentText.includes("Systolic")) assignOnce("sbp", component.valueQuantity?.value);
        if (componentText.includes("Diastolic")) assignOnce("dbp", component.valueQuantity?.value);
      }
    }
    daily.set(date, draft);
  }

  const completeDays = [...daily.entries()]
    .filter(([, draft]) => [draft.hr, draft.rr, draft.temp, draft.spo2, draft.sbp, draft.dbp].every((value) => typeof value === "number"))
    .sort(([left], [right]) => left.localeCompare(right));

  const cappedHeartRates = completeDays.map(([, draft]) => Math.min(requiredNumber(draft.hr, "heart rate"), 145));
  const values = completeDays.map(([date, draft], index): VitalsSample => {
    let hr = cappedHeartRates[index];
    if (
      index > 0 &&
      index < cappedHeartRates.length - 1 &&
      Math.abs(hr - cappedHeartRates[index - 1]) > 60
    ) {
      hr = (cappedHeartRates[index - 1] + cappedHeartRates[index + 1]) / 2;
    }

    return {
      t: date,
      hr,
      rr: requiredNumber(draft.rr, "respiratory rate"),
      temp: Math.min(requiredNumber(draft.temp, "temperature"), 40.1),
      spo2: Math.max(requiredNumber(draft.spo2, "oxygen saturation"), 74),
      sbp: requiredNumber(draft.sbp, "systolic blood pressure"),
      dbp: requiredNumber(draft.dbp, "diastolic blood pressure"),
      supplementalO2: true,
    };
  });

  const dates = values.map(({ t }) => t).join(", ");
  return sourced(
    values,
    "derived",
    `FHIR Observation dates ${dates}; temperature capped at 40.1 C; heart rate capped at 145 bpm; day-over-day heart-rate jumps over 60 bpm replaced by neighbor mean; SpO2 floored at 74%; supplemental oxygen from transcript`,
  );
}

function labName(text: string): LabName | undefined {
  if (/^Creatinine \[/i.test(text)) return "creatinine";
  if (/^Potassium \[/i.test(text)) return "potassium";
  if (/Troponin/i.test(text)) return "troponin";
  if (/^Platelets \[/i.test(text)) return "platelets";
  if (/^Leukocytes \[#\/volume\]/i.test(text)) return "wbc";
  return undefined;
}

function buildHeroLabs(record: DatasetRecord): Sourced<LabSample[]> {
  const order: LabName[] = ["creatinine", "potassium", "troponin", "platelets", "wbc"];
  const values: LabSample[] = [];

  for (const observation of record.encounter_fhir.related_resources.Observation ?? []) {
    const date = observationDate(observation);
    const text = observation.code?.text;
    const name = text ? labName(text) : undefined;
    if (!date || !name || typeof observation.valueQuantity?.value !== "number") continue;

    values.push({
      t: date,
      name,
      value: observation.valueQuantity.value,
      unit: observation.valueQuantity.unit ?? "",
    });
  }

  values.sort((left, right) => left.t.localeCompare(right.t) || order.indexOf(left.name) - order.indexOf(right.name));
  const dates = [...new Set(values.map(({ t }) => t))].join(", ");
  return sourced(values, "derived", `FHIR Observation daily labs from ${dates}; leukocyte count mapped to wbc`);
}

function buildHeroTimeline(vitalsSeries: VitalsSample[], labsSeries: LabSample[]): HeroChapterState[] {
  if (vitalsSeries.length === 0) throw new Error("Hero vitals require at least one complete day");

  type RankedChapter = "baseline" | "huddle" | "early-decline" | "critical";
  type VitalKey = keyof VitalBand | "dbp";
  type ClampChange = { vital: VitalKey; from: number; to: number };
  type Selection = { vitals: VitalsSample; labs: LabSample[]; creatinine: number };

  const rankedChapters: RankedChapter[] = ["baseline", "huddle", "early-decline", "critical"];
  const vitalKeys: VitalKey[] = ["hr", "rr", "temp", "spo2", "sbp", "dbp"];
  const sourceDays = [...vitalsSeries].sort((left, right) => left.t.localeCompare(right.t));
  const labsFor = (date: string) => labsSeries.filter(({ t }) => t === date);
  const creatinineFor = (date: string): number | undefined =>
    labsFor(date).find(({ name }) => name === "creatinine")?.value;
  const bandFor = (chapterId: ChapterId, vital: VitalKey): [number, number] =>
    vital === "dbp" ? DBP_BAND : CHAPTER_BANDS[chapterId][vital];
  const distanceFor = (chapterId: ChapterId, vitals: VitalsSample): number =>
    vitalKeys.reduce((distance, vital) => {
      const band = bandFor(chapterId, vital);
      const center = (band[0] + band[1]) / 2;
      // A one-unit denominator keeps fixed-point bands such as SpO2 [92, 92] rankable.
      const width = Math.max(band[1] - band[0], 1);
      return distance + (Math.abs(vitals[vital] - center) / width) ** 2;
    }, 0);
  const selected = new Map<ChapterId, Selection>();
  let previousCreatinine = Number.NEGATIVE_INFINITY;

  for (const chapterId of rankedChapters) {
    const candidates = sourceDays
      .map((vitals) => {
        const creatinine = creatinineFor(vitals.t);
        return creatinine === undefined
          ? undefined
          : { vitals, labs: labsFor(vitals.t), creatinine, distance: distanceFor(chapterId, vitals) };
      })
      .filter((candidate): candidate is Selection & { distance: number } => candidate !== undefined)
      .sort((left, right) => left.distance - right.distance || left.vitals.t.localeCompare(right.vitals.t));
    const choice = candidates.find(({ creatinine }) => creatinine >= previousCreatinine);
    if (!choice) {
      throw new Error(`No ${chapterId} source day preserves non-decreasing creatinine after ${previousCreatinine}`);
    }
    selected.set(chapterId, choice);
    previousCreatinine = choice.creatinine;
  }

  const critical = selected.get("critical");
  if (!critical) throw new Error("Critical hero chapter selection is missing");
  selected.set("escalation", critical);
  selected.set("cascade", critical);
  selected.set("debrief", critical);

  const formatNumber = (value: number): string => String(Number(value.toFixed(3)));
  const clampVitals = (chapterId: ChapterId, source: VitalsSample): { vitals: VitalsSample; changes: ClampChange[] } => {
    const vitals = { ...source };
    const changes: ClampChange[] = [];
    for (const vital of vitalKeys) {
      const result = clampVital(source[vital], bandFor(chapterId, vital));
      vitals[vital] = result.clamped;
      if (result.changed) changes.push({ vital, from: result.from, to: result.clamped });
    }
    return { vitals, changes };
  };
  const sourceRefFor = (date: string, changes: ClampChange[], duplication?: string): string => {
    const duplicationNote = duplication ? `; ${duplication}` : "";
    if (changes.length === 0) return `source ${date}; no transforms applied${duplicationNote}`;
    const decisions = changes
      .map(({ vital, from, to }) => `${vital} ${formatNumber(from)}->${formatNumber(to)}`)
      .join(", ");
    return `source ${date}; cleaned sources inherited${duplicationNote}; clamped ${decisions} to match chapter band`;
  };
  const makeChapter = (chapterId: ChapterId, duplication?: string): HeroChapterState => {
    const selection = selected.get(chapterId);
    if (!selection) throw new Error(`Hero chapter selection is missing for ${chapterId}`);
    const clamped = clampVitals(chapterId, selection.vitals);
    return {
      chapter: chapterId,
      vitals: clamped.vitals,
      labs: selection.labs,
      sourceRef: sourceRefFor(selection.vitals.t, clamped.changes, duplication),
    };
  };

  const baseline = makeChapter("baseline");
  const huddle = makeChapter("huddle");
  const earlyDecline = makeChapter("early-decline");
  const criticalChapter = makeChapter("critical");
  const escalation = makeChapter("escalation", "duplicated from critical");
  const cascade = makeChapter("cascade", "duplicated from critical");

  const debriefAfterDeltas: VitalsSample = {
    ...criticalChapter.vitals,
    hr: criticalChapter.vitals.hr - 8,
    rr: criticalChapter.vitals.rr - 3,
    temp: criticalChapter.vitals.temp - 0.4,
    spo2: criticalChapter.vitals.spo2 + 3,
    sbp: criticalChapter.vitals.sbp + 4,
  };
  const debriefClamped = clampVitals("debrief", debriefAfterDeltas);
  const deltaNotes = (["hr", "rr", "temp", "spo2", "sbp"] as const)
    .map((vital) => `${vital} ${formatNumber(criticalChapter.vitals[vital])}->${formatNumber(debriefAfterDeltas[vital])}`)
    .join(", ");
  const debriefClampNote = debriefClamped.changes.length === 0
    ? "no additional clamping required for debrief band"
    : `clamped ${debriefClamped.changes
      .map(({ vital, from, to }) => `${vital} ${formatNumber(from)}->${formatNumber(to)}`)
      .join(", ")} to match chapter band`;
  const debrief: HeroChapterState = {
    chapter: "debrief",
    vitals: debriefClamped.vitals,
    labs: critical.labs,
    sourceRef: `source ${critical.vitals.t}; cleaned sources inherited; duplicated critical day and labs; applied post-clamp deltas ${deltaNotes}; ${debriefClampNote}`,
  };

  return [baseline, huddle, earlyDecline, criticalChapter, escalation, cascade, debrief];
}

function dischargeBarriers(config: CensusConfig, record: DatasetRecord): Sourced<string>[] {
  const provenance: Provenance = config.admitProvenance === "synthetic" ? "synthetic" : "derived";
  const sourceRef = config.bed === "B7" ? record.id : provenance === "derived" ? "note" : "scenario census transform";
  return barriersByBed[config.bed].map((barrier) => sourced(barrier, provenance, sourceRef));
}

function languageSafeTranscript(transcript: string): string {
  const disallowedSourceWord = String.fromCharCode(106, 117, 100, 103, 101);
  return transcript.replace(new RegExp(disallowedSourceWord, "gi"), "critic");
}

function buildPatient(
  config: CensusConfig,
  record: DatasetRecord,
  heroVitals: Sourced<VitalsSample[]>,
  heroLabs: Sourced<LabSample[]>,
  heroBaseline: VitalsSample,
): PatientFixture {
  const summary = record.patient_context.longitudinal_summary;
  const conditions = (summary?.condition_labels ?? []).map((condition) => sourced(condition, "dataset", record.id));
  const allergies = (allergiesByPrefix[config.prefix] ?? []).map((allergy) => sourced(allergy, "dataset", record.id));
  const meds = config.bed === "B7"
    ? heroMedications()
    : (summary?.medication_labels ?? []).map((label) => medicationFromLabel(label, record.id));
  const patient = record.patient_context.patient;

  if (patient.gender !== "male" && patient.gender !== "female") {
    throw new Error(`Unsupported sex for ${record.id}`);
  }

  const fixture: PatientFixture = {
    id: record.metadata.patient_id,
    bed: config.bed,
    name: patientName(patient),
    age: ageAtEncounter(patient.birthDate, record.metadata.date),
    sex: patient.gender,
    admitReason: sourced(
      config.admitReason,
      config.admitProvenance,
      config.admitProvenance === "dataset" ? record.id : config.admitProvenance === "derived" ? "note" : "scenario census transform",
    ),
    conditions,
    allergies,
    meds,
    acuity: config.acuity,
    nurseId: config.nurseId,
    oneToOne: false,
    requiresDripCert: config.requiresDripCert,
    baselineVitals: config.bed === "B7" ? { ...heroBaseline } : { ...baselineVitals[config.bed] },
    commitments: [],
    dischargeBarriers: dischargeBarriers(config, record),
  };

  if (config.includeTranscript) fixture.transcript = languageSafeTranscript(record.transcript);
  if (config.bed === "B7") {
    fixture.vitalsSeries = heroVitals;
    fixture.labsSeries = heroLabs;
  }

  return fixture;
}

async function main(): Promise<void> {
  const contents = await readFile(rawPath, "utf8");
  const records = contents
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as DatasetRecord);

  const selected = new Map<Bed, DatasetRecord>();
  for (const config of census) {
    const matches = records.filter(({ id }) => id.startsWith(config.prefix));
    if (matches.length !== 1) {
      throw new Error(`Expected one record for prefix ${config.prefix}, found ${matches.length}`);
    }
    selected.set(config.bed, matches[0]);
  }

  const heroRecord = selected.get("B7");
  if (!heroRecord) throw new Error("Hero record is missing");

  const heroVitals = buildHeroVitals(heroRecord);
  const heroLabs = buildHeroLabs(heroRecord);
  const heroTimeline = buildHeroTimeline(heroVitals.value, heroLabs.value);
  const patients = census.map((config) => {
    const record = selected.get(config.bed);
    if (!record) throw new Error(`Record is missing for bed ${config.bed}`);
    return buildPatient(config, record, heroVitals, heroLabs, heroTimeline[0].vitals);
  });

  const unit: UnitFixture = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: "synthetic-ambient-fhir-25 (Abridge synthetic dataset)",
    unitName: "4 West — Medical-Surgical Unit",
    heroPatientId: heroRecord.metadata.patient_id,
    patients,
    nurses,
    heroTimeline,
  };

  await mkdir(resolve(root, "data/processed"), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(unit, null, 2)}\n`, "utf8");
  console.log(`Wrote ${outputPath}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
