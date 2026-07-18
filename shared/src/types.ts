export type Provenance = "dataset" | "derived" | "synthetic";

export interface Sourced<T> {
  value: T;
  provenance: Provenance;
  /** Pointer back to the source: record id, transcript line, FHIR resource, or transform note. */
  sourceRef?: string;
}

export interface VitalsSample {
  /** ISO date or scenario-relative label */
  t: string;
  hr: number;
  rr: number;
  temp: number;
  spo2: number;
  sbp: number;
  dbp: number;
  supplementalO2: boolean;
}

export type LabName = "creatinine" | "potassium" | "troponin" | "platelets" | "wbc";

export interface LabSample {
  t: string;
  name: LabName;
  value: number;
  unit: string;
}

export interface Medication {
  name: string;
  dose: string;
  route: string;
  frequency: string;
  provenance: Provenance;
  sourceRef?: string;
}

export type CommitmentKind =
  | "monitoring"
  | "intervention"
  | "communication"
  | "safety"
  | "med-review"
  | "dietary";

export type CommitmentOwner =
  | "nursing"
  | "pharmacy"
  | "provider"
  | "dietary"
  | "case-management"
  | "transport";

export type CommitmentStatus = "active" | "due" | "overdue" | "done" | "escalated";

/** A promise made in conversation, tracked as an accountable operational object. */
export interface Commitment {
  id: string;
  patientId: string;
  /** Verbatim quote from the transcript this commitment derives from. */
  quote: string;
  speaker: "DR" | "PT" | "NURSE" | "FAMILY";
  kind: CommitmentKind;
  description: string;
  owner: CommitmentOwner;
  schedule?: string;
  /** Clinical condition that re-activates or escalates this commitment. */
  trigger?: string;
  status: CommitmentStatus;
  provenance: Provenance;
  sourceRef?: string;
}

export interface PatientFixture {
  id: string;
  bed: string;
  name: string;
  age: number;
  sex: "male" | "female";
  admitReason: Sourced<string>;
  conditions: Sourced<string>[];
  allergies: Sourced<string>[];
  meds: Medication[];
  /** Nursing acuity 1 (lowest) – 5 (highest). */
  acuity: 1 | 2 | 3 | 4 | 5;
  nurseId: string;
  oneToOne: boolean;
  requiresDripCert: boolean;
  baselineVitals: VitalsSample;
  vitalsSeries?: Sourced<VitalsSample[]>;
  labsSeries?: Sourced<LabSample[]>;
  transcript?: string;
  commitments: Commitment[];
  dischargeBarriers: Sourced<string>[];
}

export interface NurseFixture {
  id: string;
  name: string;
  role: "charge" | "rn";
  dripCertified: boolean;
  maxRatio: number;
}

export type ChapterId =
  | "baseline"
  | "huddle"
  | "early-decline"
  | "critical"
  | "escalation"
  | "cascade"
  | "debrief";

export interface HeroChapterState {
  chapter: ChapterId;
  vitals: VitalsSample;
  labs: LabSample[];
  sourceRef: string;
}

export interface UnitFixture {
  schemaVersion: 1;
  generatedAt: string;
  source: string;
  unitName: string;
  heroPatientId: string;
  patients: PatientFixture[];
  nurses: NurseFixture[];
  heroTimeline: HeroChapterState[];
}
