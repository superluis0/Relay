import type {
  AuditEntry,
  Commitment,
  DecisionRecord,
  EwsAlert,
  HuddlePlan,
  LabSample,
  PatientLive,
  Proposal,
  SbarDraft,
  ScenarioStatus,
  UnitFixture,
  UnitStateSnapshot,
  VitalsSample,
} from "@relay/shared";

import unitJson from "../../../data/processed/unit.json";
import extractionHero from "../../../data/cache/extraction-hero.json";

const unit = unitJson as UnitFixture;

/** Deterministic 0..1 from integer seed. */
function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function vitalsAt(
  base: VitalsSample,
  t: string,
  seed: number,
  drift: { spo2?: number; hr?: number; temp?: number; rr?: number } = {},
): VitalsSample {
  const j = (k: number, amp: number) => (hash01(seed * 17 + k) - 0.5) * 2 * amp;
  return {
    t,
    hr: round(base.hr + (drift.hr ?? 0) + j(1, 3), 0),
    rr: round(base.rr + (drift.rr ?? 0) + j(2, 1), 0),
    temp: round(base.temp + (drift.temp ?? 0) + j(3, 0.15), 1),
    spo2: round(base.spo2 + (drift.spo2 ?? 0) + j(4, 0.8), 0),
    sbp: round(base.sbp + j(5, 4), 0),
    dbp: round(base.dbp + j(6, 3), 0),
    supplementalO2: base.supplementalO2,
  };
}

/** 12 samples over trailing 3h ending at endIso. */
function seriesAround(
  base: VitalsSample,
  endIso: string,
  seed: number,
  declining: boolean,
): VitalsSample[] {
  const end = new Date(endIso).getTime();
  const out: VitalsSample[] = [];
  for (let i = 0; i < 12; i++) {
    const minutesBack = (11 - i) * 15;
    const t = new Date(end - minutesBack * 60_000).toISOString();
    const progress = i / 11;
    const drift = declining
      ? {
          spo2: -2.5 * progress,
          hr: 8 * progress,
          rr: 2 * progress,
          temp: 0.3 * progress,
        }
      : {
          spo2: (hash01(seed + i) - 0.5) * 1.2,
          hr: (hash01(seed + i + 3) - 0.5) * 4,
        };
    out.push(vitalsAt(base, t, seed + i * 31, drift));
  }
  return out;
}

function estimateEws(v: VitalsSample): number {
  let score = 0;
  if (v.rr <= 8 || v.rr >= 25) score += 3;
  else if (v.rr >= 21) score += 2;
  else if (v.rr <= 11) score += 1;
  if (v.spo2 <= 91) score += 3;
  else if (v.spo2 <= 93) score += 2;
  else if (v.spo2 <= 95) score += 1;
  if (v.supplementalO2) score += 2;
  if (v.temp <= 35.0 || v.temp >= 39.1) score += 2;
  else if (v.temp >= 38.1 || v.temp <= 36.0) score += 1;
  if (v.sbp <= 90 || v.sbp >= 220) score += 3;
  else if (v.sbp <= 100) score += 2;
  else if (v.sbp <= 110) score += 1;
  if (v.hr <= 40 || v.hr >= 131) score += 3;
  else if (v.hr >= 111 || v.hr <= 50) score += 2;
  else if (v.hr >= 91) score += 1;
  return score;
}

const SIM_DATE = "2026-01-15";
const BOOKMARKS: ScenarioStatus["bookmarks"] = [
  { label: "baseline", simTime: `${SIM_DATE}T07:00:00.000Z` },
  { label: "huddle", simTime: `${SIM_DATE}T08:00:00.000Z` },
  { label: "early-decline", simTime: `${SIM_DATE}T10:00:00.000Z` },
  { label: "critical", simTime: `${SIM_DATE}T11:30:00.000Z` },
  { label: "escalation", simTime: `${SIM_DATE}T12:30:00.000Z` },
  { label: "cascade", simTime: `${SIM_DATE}T13:30:00.000Z` },
  { label: "debrief", simTime: `${SIM_DATE}T15:00:00.000Z` },
];

const EARLY_DECLINE = unit.heroTimeline.find((c) => c.chapter === "early-decline");
const HERO_ID = unit.heroPatientId;
const SIM_TIME = BOOKMARKS.find((b) => b.label === "early-decline")!.simTime;

function buildHeroCommitments(): Commitment[] {
  const raw = extractionHero.commitments as Commitment[];
  const statusById: Record<string, Commitment["status"]> = {
    "c-hero-1": "active",
    "c-hero-2": "active",
    "c-hero-3": "due",
    "c-hero-4": "active",
    "c-hero-5": "overdue",
    "c-hero-6": "active",
    "c-hero-7": "escalated",
    "c-hero-8": "active",
    "c-hero-9": "active",
  };
  return raw.map((c) => ({
    ...c,
    status: statusById[c.id] ?? c.status,
  }));
}

function recentLabsFor(patient: UnitFixture["patients"][number], isHero: boolean): LabSample[] {
  if (isHero && patient.labsSeries?.value?.length) {
    // Last two calendar days of each lab name for mini-table + rising creatinine.
    const byName = new Map<string, LabSample[]>();
    for (const lab of patient.labsSeries.value) {
      const list = byName.get(lab.name) ?? [];
      list.push(lab);
      byName.set(lab.name, list);
    }
    const out: LabSample[] = [];
    for (const [, samples] of byName) {
      const sorted = [...samples].sort((a, b) => a.t.localeCompare(b.t));
      out.push(...sorted.slice(-2));
    }
    return out.sort((a, b) => a.t.localeCompare(b.t) || a.name.localeCompare(b.name));
  }
  if (isHero && EARLY_DECLINE) {
    return EARLY_DECLINE.labs;
  }
  // Sparse synthetic recent labs for non-hero beds.
  const seed = patient.bed.charCodeAt(1);
  return [
    {
      t: `${SIM_DATE}T06:00:00.000Z`,
      name: "creatinine",
      value: round(0.9 + hash01(seed) * 0.4, 2),
      unit: "mg/dL",
    },
    {
      t: `${SIM_DATE}T06:00:00.000Z`,
      name: "potassium",
      value: round(3.8 + hash01(seed + 1) * 0.6, 1),
      unit: "mmol/L",
    },
    {
      t: `${SIM_DATE}T06:00:00.000Z`,
      name: "wbc",
      value: round(6 + hash01(seed + 2) * 5, 1),
      unit: "10*3/uL",
    },
  ];
}

function buildPatients(commitments: Commitment[]): PatientLive[] {
  return unit.patients.map((p, idx) => {
    const isHero = p.id === HERO_ID;
    const baseVitals: VitalsSample = isHero && EARLY_DECLINE ? EARLY_DECLINE.vitals : p.baselineVitals;
    const recentVitals = seriesAround(baseVitals, SIM_TIME, idx * 100 + 7, isHero);
    const currentVitals = recentVitals[recentVitals.length - 1] ?? baseVitals;
    const ews = isHero ? 5 : Math.min(4, estimateEws(currentVitals));
    let ewsTrend: PatientLive["ewsTrend"] = "stable";
    let status: PatientLive["status"] = "stable";
    if (isHero) {
      ewsTrend = "rising";
      status = "watch";
    } else if (ews >= 3) {
      ewsTrend = "rising";
      status = "watch";
    } else if (p.acuity >= 3 && hash01(idx + 40) > 0.6) {
      ewsTrend = "falling";
      status = "recovering";
    }

    return {
      ...p,
      commitments: isHero ? commitments : p.commitments,
      currentVitals,
      recentVitals,
      recentLabs: recentLabsFor(p, isHero),
      ews,
      ewsTrend,
      status,
    };
  });
}

function buildProposals(): Proposal[] {
  return [
    {
      id: "prop-rrt-hero",
      agent: "surveillance",
      kind: "escalate-rapid-response",
      tier: 2,
      patientId: HERO_ID,
      title: "Escalate rapid response — progressive hypoxemia",
      detail:
        "SpO2 declining on supplemental O2 with rising HR/RR over the trailing 3h window. EWS 5 (rising). Rapid response team activation recommended for bedside reassessment and escalation pathway.",
      evidence: [
        {
          kind: "vital",
          ref: "spo2 slope −0.9%/h over trailing 3h window (88% latest)",
        },
        {
          kind: "vital",
          ref: "hr rising +2.1/h; rr climbing into low 20s",
        },
        {
          kind: "commitment",
          ref: "c-hero-7 continuous O2 titration — status escalated",
        },
        {
          kind: "policy",
          ref: "Unit RRT trigger: EWS ≥5 with rising trend on O2",
        },
      ],
      projectedImpact:
        "Earlier RRT presence; reduces risk of unplanned ICU transfer without team support.",
      status: "pending",
      requiresSecondSigner: false,
      createdSimTime: `${SIM_DATE}T09:48:00.000Z`,
      createdSeq: 42,
    },
    {
      id: "prop-rebalance-blocked",
      agent: "staffing",
      kind: "rebalance-assignments",
      tier: 2,
      title: "Rebalance assignments — drip-certified coverage",
      detail:
        "Proposed move of a drip-required patient onto a non-certified nurse to equalize acuity load. Hard gate rejected the assignment change.",
      evidence: [
        {
          kind: "assignment",
          ref: "Proposed: B7 (requiresDripCert) → n2 Marcus Webb",
        },
        {
          kind: "policy",
          ref: "Infusion-certified RN required for continuous vasoactive / high-alert drips",
        },
      ],
      projectedImpact: "Would reduce max load on n3 from 7 → 5 acuity points.",
      status: "blocked",
      blockedReason:
        "Blocked: target nurse lacks infusion certification required for patient drip regimen. Reassign only to drip-certified RNs (n1, n3) or hold move until cert coverage is available.",
      requiresSecondSigner: true,
      createdSimTime: `${SIM_DATE}T09:12:00.000Z`,
      createdSeq: 28,
    },
    {
      id: "prop-notify-provider-done",
      agent: "coordination",
      kind: "notify-provider",
      tier: 1,
      patientId: HERO_ID,
      title: "Notify covering provider — early decline",
      detail: "Provider notified of EWS rise and SpO2 trajectory at start of watch window.",
      evidence: [
        { kind: "vital", ref: "EWS crossed 4 → 5 at 09:30" },
      ],
      projectedImpact: "Provider awareness established before RRT consideration.",
      status: "approved",
      requiresSecondSigner: false,
      createdSimTime: `${SIM_DATE}T09:32:00.000Z`,
      createdSeq: 35,
      decidedSimTime: `${SIM_DATE}T09:34:00.000Z`,
      decidedSeq: 36,
      decidedBy: "charge-rn",
      effects: ["Provider page logged", "Care team timeline annotated"],
    },
  ];
}

function buildDecisions(): DecisionRecord[] {
  return [
    {
      id: "dec-08",
      agent: "surveillance",
      simTime: `${SIM_DATE}T09:48:00.000Z`,
      seq: 42,
      evidence: [
        { kind: "vital", ref: "spo2 slope −0.9%/h trailing 3h" },
        { kind: "vital", ref: "EWS 5 rising" },
      ],
      rule: "RRT-EWS-RISING: EWS≥5 AND spo2_slope < −0.5%/h on O2 → propose escalate-rapid-response",
      summary: "Opened Tier-2 rapid response proposal for hero patient",
      proposalId: "prop-rrt-hero",
    },
    {
      id: "dec-07",
      agent: "workflow",
      simTime: `${SIM_DATE}T09:40:00.000Z`,
      seq: 40,
      evidence: [
        { kind: "commitment", ref: "c-hero-5 evening family update overdue" },
      ],
      rule: "COMMITMENT-DUE: status overdue → surface in charge queue",
      summary: "Flagged overdue family communication commitment",
    },
    {
      id: "dec-06",
      agent: "coordination",
      simTime: `${SIM_DATE}T09:34:00.000Z`,
      seq: 36,
      evidence: [{ kind: "vital", ref: "EWS 4→5 transition" }],
      rule: "NOTIFY-ON-WATCH: first watch entry → notify covering provider",
      summary: "Provider notification approved and applied",
      proposalId: "prop-notify-provider-done",
    },
    {
      id: "dec-05",
      agent: "staffing",
      simTime: `${SIM_DATE}T09:12:00.000Z`,
      seq: 28,
      evidence: [
        { kind: "assignment", ref: "n3 load 7 vs maxRatio 5" },
        { kind: "policy", ref: "drip certification invariant" },
      ],
      rule: "REBALANCE-IF-LOAD: maxLoad > maxRatio → propose rebalance",
      summary: "Rebalance proposal blocked by infusion-cert gate",
      proposalId: "prop-rebalance-blocked",
    },
    {
      id: "dec-04",
      agent: "discharge",
      simTime: `${SIM_DATE}T08:45:00.000Z`,
      seq: 22,
      evidence: [
        { kind: "assignment", ref: "B2 discharge barriers: placement pending" },
      ],
      rule: "DISCHARGE-BARRIER: active barrier → hold expedite",
      summary: "Held discharge expedite for Latoyia Wilkinson — placement pending",
    },
    {
      id: "dec-03",
      agent: "orchestrator",
      simTime: `${SIM_DATE}T08:15:00.000Z`,
      seq: 18,
      evidence: [{ kind: "policy", ref: "shift huddle window 07:45–08:30" }],
      rule: "ORCH-HUDDLE: bookmark huddle → assemble ranked plan",
      summary: "Shift huddle plan available for charge review",
    },
    {
      id: "dec-02",
      agent: "surveillance",
      simTime: `${SIM_DATE}T08:05:00.000Z`,
      seq: 14,
      evidence: [{ kind: "vital", ref: "unit-wide vitals poll baseline" }],
      rule: "EWS-SCAN: recompute partial EWS each observation window",
      summary: "Baseline EWS scan complete — no unit-wide alerts",
    },
    {
      id: "dec-01",
      agent: "workflow",
      simTime: `${SIM_DATE}T07:20:00.000Z`,
      seq: 8,
      evidence: [
        { kind: "commitment", ref: "morning lab draws scheduled daily-0600" },
      ],
      rule: "WORKFLOW-AM: open morning monitoring commitments",
      summary: "Activated morning lab and med-review commitments for hero",
    },
  ];
}

function buildAudit(): AuditEntry[] {
  return [
    {
      id: "aud-10",
      seq: 42,
      simTime: `${SIM_DATE}T09:48:00.000Z`,
      actor: "surveillance",
      action: "proposal.created escalate-rapid-response",
      proposalId: "prop-rrt-hero",
    },
    {
      id: "aud-09",
      seq: 40,
      simTime: `${SIM_DATE}T09:40:00.000Z`,
      actor: "workflow",
      action: "commitment.status overdue",
      writeBack: "c-hero-5 → overdue",
    },
    {
      id: "aud-08",
      seq: 36,
      simTime: `${SIM_DATE}T09:34:00.000Z`,
      actor: "charge-rn",
      action: "proposal.approved notify-provider",
      proposalId: "prop-notify-provider-done",
      writeBack: "Provider page logged; care team timeline annotated",
    },
    {
      id: "aud-07",
      seq: 35,
      simTime: `${SIM_DATE}T09:32:00.000Z`,
      actor: "coordination",
      action: "proposal.created notify-provider",
      proposalId: "prop-notify-provider-done",
    },
    {
      id: "aud-06",
      seq: 30,
      simTime: `${SIM_DATE}T09:20:00.000Z`,
      actor: "gate",
      action: "proposal.blocked rebalance-assignments",
      proposalId: "prop-rebalance-blocked",
      writeBack: "infusion-certification invariant",
    },
    {
      id: "aud-05",
      seq: 28,
      simTime: `${SIM_DATE}T09:12:00.000Z`,
      actor: "staffing",
      action: "proposal.created rebalance-assignments",
      proposalId: "prop-rebalance-blocked",
    },
    {
      id: "aud-04",
      seq: 22,
      simTime: `${SIM_DATE}T08:45:00.000Z`,
      actor: "discharge",
      action: "decision hold expedite-discharge-review",
    },
    {
      id: "aud-03",
      seq: 18,
      simTime: `${SIM_DATE}T08:15:00.000Z`,
      actor: "orchestrator",
      action: "huddle.plan assembled",
    },
    {
      id: "aud-02",
      seq: 12,
      simTime: `${SIM_DATE}T07:45:00.000Z`,
      actor: "scenario-replay",
      action: "seek early-decline",
      writeBack: `simTime → ${SIM_TIME}`,
    },
    {
      id: "aud-01",
      seq: 1,
      simTime: `${SIM_DATE}T07:00:00.000Z`,
      actor: "scenario-replay",
      action: "scenario.loaded unit-shift-2026-01-15",
    },
  ];
}

function buildHuddle(): HuddlePlan {
  const patients = unit.patients;
  const byId = (id: string) => patients.find((p) => p.id === id);
  const hero = byId(HERO_ID)!;
  const b3 = byId("74919836-2db2-2f73-d2cf-5287a180b0ff")!;
  const b6 = byId("25fb1227-d194-b15e-e099-7cffcd6081ec")!;
  const b8 = byId("4b4735a2-ee12-ec86-041f-3ba4d5c81ec9")!;
  const b1 = byId("374e68b2-ee15-0852-cd48-3c7b6fd8e114")!;

  return {
    generatedSimTime: `${SIM_DATE}T08:15:00.000Z`,
    items: [
      {
        rank: 1,
        patientId: HERO_ID,
        headline: `${hero.bed} ${hero.name} — progressive hypoxemia on O2`,
        why: "EWS 5 rising; SpO2 trajectory warrants watch and RRT readiness",
        evidence: [
          { kind: "vital", ref: "EWS 5 rising; spo2 ~88% on O2" },
          { kind: "commitment", ref: "O2 titration commitment escalated" },
        ],
      },
      {
        rank: 2,
        patientId: b3.id,
        headline: `${b3.bed} ${b3.name} — acuity 3, supplemental watch`,
        why: "Elevated RR baseline; keep close SpO2 surveillance",
        evidence: [{ kind: "vital", ref: `rr ${b3.baselineVitals.rr}, spo2 ${b3.baselineVitals.spo2}` }],
      },
      {
        rank: 3,
        patientId: b6.id,
        headline: `${b6.bed} ${b6.name} — drip-capable assignment`,
        why: "Acuity 3 on drip-certified nurse; protect cert coverage",
        evidence: [{ kind: "assignment", ref: "n1 dripCertified=true" }],
      },
      {
        rank: 4,
        patientId: b8.id,
        headline: `${b8.bed} ${b8.name} — co-assigned with hero on n3`,
        why: "n3 carries hero (acuity 4) + B8 (3); load pressure",
        evidence: [{ kind: "assignment", ref: "n3 Σ acuity high vs maxRatio 5" }],
      },
      {
        rank: 5,
        patientId: b1.id,
        headline: `${b1.bed} ${b1.name} — sepsis watch cellulitis`,
        why: "Fever trend; continue sepsis pathway observations",
        evidence: [{ kind: "vital", ref: `temp ${b1.baselineVitals.temp}` }],
      },
    ],
    staffing: {
      sigmaBefore: 2.45,
      sigmaAfter: 1.12,
      maxLoadBefore: 7,
      maxLoadAfter: 5,
      ratioViolations: 1,
      handoffs: 2,
      solveMs: 18,
      moves: [
        { bed: "B8", from: "n3", to: "n1" },
        { bed: "B3", from: "n4", to: "n2" },
      ],
    },
    narrative:
      "Priority one is B7 Ariane Runolfsson — early decline on oxygen with rising EWS. Hold drip-certified coverage on n3; do not move the hero to a non-certified nurse. Second focus is load leveling off n3 without breaking infusion cert rules. Morning labs and med review for renal recovery stay on the board.",
    narrativeSource: "prewarmed",
  };
}

const alerts: EwsAlert[] = [
  {
    patientId: HERO_ID,
    ewsScore: 5,
    slope: "HR +2.1/h, SpO2 −0.9/h over trailing 3h window",
    suppressed: false,
  },
];

/** Prewarmed SBAR draft for the hero patient (preview mode / offline UI). */
function buildSbar(hero: PatientLive): SbarDraft {
  const latest =
    hero.recentVitals[hero.recentVitals.length - 1] ?? hero.currentVitals;
  const acuteConditions = hero.conditions
    .map((c) => c.value)
    .filter(
      (v) =>
        /acute|pneumonia|infarction|sepsis|hypox|COVID|hypertension/i.test(v),
    )
    .slice(0, 4);
  const creatLabs = hero.recentLabs
    .filter((l) => /creatinine/i.test(l.name))
    .sort((a, b) => a.t.localeCompare(b.t));
  const latestCreat = creatLabs[creatLabs.length - 1];
  const creatNote = latestCreat
    ? `latest creatinine ${latestCreat.value} ${latestCreat.unit}`
    : "creatinine rising on serial labs";

  return {
    situation: `${hero.bed} ${hero.name}: SpO₂ ${latest.spo2}%, HR ${latest.hr}, temp ${latest.temp}°C, RR ${latest.rr}; EWS ${hero.ews} trend rising.`,
    background: `Admit reason: ${hero.admitReason.value}. Acute conditions: ${
      acuteConditions.length > 0
        ? acuteConditions.join("; ")
        : "respiratory failure on isolation"
    }. Allergy: tree nuts.`,
    assessment: `Declining SpO₂ and HR trend; creatinine rising (${creatNote}).`,
    recommendation: "Rapid response evaluation; review current medications",
    source: "prewarmed",
  };
}

export function buildPreviewSnapshot(): UnitStateSnapshot {
  const commitments = buildHeroCommitments();
  const patients = buildPatients(commitments);
  const proposals = buildProposals();
  const decisions = buildDecisions();
  const audit = buildAudit();
  const huddle = buildHuddle();
  const hero = patients.find((p) => p.id === HERO_ID)!;
  const sbar = buildSbar(hero);

  const scenario: ScenarioStatus = {
    scriptId: "unit-shift-2026-01-15",
    playing: false,
    simTime: SIM_TIME,
    speed: 60,
    bookmarks: BOOKMARKS,
    currentBookmark: "early-decline",
  };

  return {
    runId: "preview-run-glass-brain",
    seq: 42,
    unitName: unit.unitName,
    scenario,
    patients,
    nurses: unit.nurses,
    commitments,
    proposals,
    decisions,
    audit,
    alerts,
    huddle,
    sbar,
  };
}

export const PREVIEW_UNIT_NAME = unit.unitName;
