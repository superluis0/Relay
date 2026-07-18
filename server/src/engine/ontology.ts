import type {
  AuditEntry,
  Commitment,
  CommitmentStatus,
  DecisionRecord,
  EwsAlert,
  HuddlePlan,
  LabSample,
  NurseFixture,
  PatientFixture,
  Proposal,
  SbarDraft,
  ScenarioStatus,
  UnitStateSnapshot,
  VitalsSample,
} from "@relay/shared";

import { calculateEws } from "../agents/surveillance";

export interface IngestionBatch {
  simTime: string;
  vitals?: { patientId: string; sample: VitalsSample }[];
  labs?: { patientId: string; samples: LabSample[] }[];
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class OntologyStore {
  private state: UnitStateSnapshot;
  private idCounter = 0;

  constructor(
    runId: string,
    unitName: string,
    patients: PatientFixture[],
    nurses: NurseFixture[],
    commitments: Commitment[],
    scenario: ScenarioStatus,
  ) {
    this.state = {
      runId,
      seq: 0,
      unitName,
      scenario: clone(scenario),
      patients: patients.map((patient) => {
        const initialVitals = clone(patient.baselineVitals);
        return {
          ...clone(patient),
          commitments: [],
          currentVitals: initialVitals,
          recentVitals: [],
          recentLabs: [],
          ews: calculateEws(initialVitals),
          ewsTrend: "stable",
          status: "stable",
        };
      }),
      nurses: clone(nurses),
      commitments: clone(commitments),
      proposals: [],
      decisions: [],
      audit: [],
      alerts: [],
    };
  }

  snapshot(): UnitStateSnapshot {
    return clone(this.state);
  }

  nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter.toString().padStart(5, "0")}`;
  }

  private bump(): number {
    this.state.seq += 1;
    return this.state.seq;
  }

  ingest(batch: IngestionBatch): void {
    if (this.state.scenario.simTime !== batch.simTime) {
      this.state.scenario.simTime = batch.simTime;
      const currentBookmark = [...this.state.scenario.bookmarks]
        .reverse()
        .find((bookmark) => Date.parse(bookmark.simTime) <= Date.parse(batch.simTime));
      this.state.scenario.currentBookmark = currentBookmark?.label ?? "baseline";
      this.bump();
    }
    for (const observation of batch.vitals ?? []) {
      const patient = this.state.patients.find((candidate) => candidate.id === observation.patientId);
      if (!patient) continue;
      const priorEws = patient.ews;
      patient.currentVitals = clone(observation.sample);
      patient.recentVitals = [...patient.recentVitals, clone(observation.sample)].slice(-16);
      patient.ews = calculateEws(observation.sample);
      patient.ewsTrend = patient.ews > priorEws ? "rising" : patient.ews < priorEws ? "falling" : "stable";
      this.bump();
    }
    for (const observation of batch.labs ?? []) {
      const patient = this.state.patients.find((candidate) => candidate.id === observation.patientId);
      if (!patient) continue;
      patient.recentLabs = [...patient.recentLabs, ...clone(observation.samples)].slice(-12);
      this.bump();
    }
  }

  setPlaying(playing: boolean, speed?: number): void {
    if (this.state.scenario.playing !== playing || speed !== undefined) {
      this.state.scenario.playing = playing;
      if (speed !== undefined) this.state.scenario.speed = speed;
      this.bump();
    }
  }

  addDecision(draft: Omit<DecisionRecord, "id" | "seq" | "simTime">): DecisionRecord {
    const decision: DecisionRecord = {
      ...clone(draft),
      id: this.nextId("decision"),
      simTime: this.state.scenario.simTime,
      seq: this.bump(),
    };
    this.state.decisions.push(decision);
    return clone(decision);
  }

  addProposal(draft: Omit<Proposal, "id" | "createdSeq" | "createdSimTime">): Proposal {
    const proposal: Proposal = {
      ...clone(draft),
      id: this.nextId("proposal"),
      createdSimTime: this.state.scenario.simTime,
      createdSeq: this.bump(),
    };
    this.state.proposals.push(proposal);
    return clone(proposal);
  }

  updateProposal(id: string, changes: Partial<Proposal>): Proposal | undefined {
    const proposal = this.state.proposals.find((candidate) => candidate.id === id);
    if (!proposal) return undefined;
    Object.assign(proposal, clone(changes));
    this.bump();
    return clone(proposal);
  }

  addAudit(entry: Omit<AuditEntry, "id" | "seq" | "simTime">): AuditEntry {
    const audit: AuditEntry = {
      ...clone(entry),
      id: this.nextId("audit"),
      simTime: this.state.scenario.simTime,
      seq: this.bump(),
    };
    this.state.audit.push(audit);
    return clone(audit);
  }

  addAlert(alert: EwsAlert): void {
    this.state.alerts.push(clone(alert));
    this.bump();
  }

  setPatientStatus(patientId: string, status: "stable" | "watch" | "escalated" | "recovering"): void {
    const patient = this.state.patients.find((candidate) => candidate.id === patientId);
    if (patient && patient.status !== status) {
      patient.status = status;
      this.bump();
    }
  }

  setCommitmentStatus(id: string, status: CommitmentStatus): void {
    const commitment = this.state.commitments.find((candidate) => candidate.id === id);
    if (commitment && commitment.status !== status) {
      commitment.status = status;
      this.bump();
    }
  }

  /** Live intake: add a newly admitted patient to the unit mid-run. */
  addPatient(fixture: PatientFixture): void {
    const initialVitals = clone(fixture.baselineVitals);
    this.state.patients.push({
      ...clone(fixture),
      commitments: [],
      currentVitals: initialVitals,
      recentVitals: [],
      recentLabs: [],
      ews: calculateEws(initialVitals),
      ewsTrend: "stable",
      status: "stable",
    });
    this.bump();
  }

  replacePatientCommitments(patientId: string, commitments: Commitment[]): void {
    this.state.commitments = [
      ...this.state.commitments.filter((commitment) => commitment.patientId !== patientId),
      ...clone(commitments),
    ];
    this.bump();
  }

  reassignPatient(patientId: string, nurseId: string): void {
    const patient = this.state.patients.find((candidate) => candidate.id === patientId);
    if (patient && patient.nurseId !== nurseId) {
      patient.nurseId = nurseId;
      this.bump();
    }
  }

  setHuddle(huddle: HuddlePlan): void {
    this.state.huddle = clone(huddle);
    this.bump();
  }

  setSbar(sbar: SbarDraft): void {
    this.state.sbar = clone(sbar);
    this.bump();
  }
}
