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

// ---------------------------------------------------------------------------
// NIGHTINGALE runtime contracts
//
// The runtime is a reactive engine with no scenario awareness: agents are pure
// functions over unit state, and the Scenario Replay layer is only a data
// injector feeding timestamped observations into the ontology. In production
// an EHR/device ingestion adapter replaces the injector; the engine and agent
// contracts below are unchanged by that swap.
// ---------------------------------------------------------------------------

export type AgentId =
  | "surveillance"
  | "workflow"
  | "coordination"
  | "staffing"
  | "discharge"
  | "orchestrator";

export type ActionTier = 0 | 1 | 2 | 3;

export type ActionKind =
  | "escalate-rapid-response"
  | "notify-provider"
  | "page-role"
  | "hold-med-pending-review"
  | "reassign-patient"
  | "rebalance-assignments"
  | "update-care-plan"
  | "expedite-discharge-review"
  | "generate-handoff";

export interface EvidenceRef {
  kind: "vital" | "lab" | "commitment" | "assignment" | "policy" | "transcript";
  /** Human-readable pointer, e.g. "spo2 slope -0.9%/h over trailing 3h window". */
  ref: string;
}

/** Structured record of a deterministic agent decision — evidence, rule, outcome. Not free text. */
export interface DecisionRecord {
  id: string;
  agent: AgentId;
  /** Simulated clock time (ISO) at which the decision was computed. */
  simTime: string;
  seq: number;
  evidence: EvidenceRef[];
  rule: string;
  summary: string;
  proposalId?: string;
}

export interface Proposal {
  id: string;
  agent: AgentId;
  kind: ActionKind;
  tier: ActionTier;
  patientId?: string;
  title: string;
  detail: string;
  evidence: EvidenceRef[];
  projectedImpact: string;
  status: "pending" | "approved" | "denied" | "blocked" | "auto-applied" | "superseded";
  /** Set by the deterministic gate when a hard invariant rejects the action. */
  blockedReason?: string;
  requiresSecondSigner: boolean;
  createdSimTime: string;
  createdSeq: number;
  decidedSimTime?: string;
  decidedSeq?: number;
  decidedBy?: string;
  /** Human-readable write-back descriptions applied on approval. */
  effects?: string[];
}

export interface AuditEntry {
  id: string;
  seq: number;
  simTime: string;
  /** "charge-rn" | AgentId | "gate" | "scenario-replay" */
  actor: string;
  action: string;
  proposalId?: string;
  writeBack?: string;
}

export interface AssignmentMove {
  bed: string;
  from: string;
  to: string;
}

export interface StaffingSolveReport {
  sigmaBefore: number;
  sigmaAfter: number;
  maxLoadBefore: number;
  maxLoadAfter: number;
  ratioViolations: number;
  handoffs: number;
  solveMs: number;
  moves: AssignmentMove[];
}

export interface HuddleItem {
  rank: number;
  patientId: string;
  headline: string;
  why: string;
  evidence: EvidenceRef[];
}

export interface HuddlePlan {
  generatedSimTime: string;
  items: HuddleItem[];
  staffing: StaffingSolveReport;
  narrative?: string;
  narrativeSource: "live" | "prewarmed";
}

export interface SbarDraft {
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  source: "live" | "prewarmed";
}

export interface EwsAlert {
  patientId: string;
  ewsScore: number;
  /** e.g. "HR +2.1/h, SpO2 -0.8/h over trailing 3h window". */
  slope: string;
  suppressed: boolean;
}

export interface PatientLive extends PatientFixture {
  currentVitals: VitalsSample;
  /** Trailing window of observed samples the agents compute over. */
  recentVitals: VitalsSample[];
  recentLabs: LabSample[];
  /** Partial early-warning score (NEWS2-style; not validated NEWS2 — inputs incomplete by design). */
  ews: number;
  ewsTrend: "rising" | "stable" | "falling";
  status: "stable" | "watch" | "escalated" | "recovering";
}

export interface ScenarioStatus {
  /** Which scenario script is loaded. */
  scriptId: string;
  playing: boolean;
  /** Simulated clock (ISO). Advances only via play ticks, step, or seek. */
  simTime: string;
  /** Sim-minutes advanced per real second while playing. */
  speed: number;
  /** Named seek targets mapped to sim times. */
  bookmarks: { label: ChapterId; simTime: string }[];
  /** Last bookmark at or before simTime, for display only. */
  currentBookmark: ChapterId;
}

export interface UnitStateSnapshot {
  runId: string;
  seq: number;
  unitName: string;
  scenario: ScenarioStatus;
  patients: PatientLive[];
  nurses: NurseFixture[];
  commitments: Commitment[];
  proposals: Proposal[];
  decisions: DecisionRecord[];
  audit: AuditEntry[];
  alerts: EwsAlert[];
  huddle?: HuddlePlan;
  sbar?: SbarDraft;
}
