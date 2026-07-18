<div align="center">

<img src="docs/assets/hero.svg?v=2" alt="Relay: ambient AI turned the clinical conversation into a note. Relay turns it into actionable intelligence." width="100%">

<br>

**[The console](#the-console-in-one-frame)** &nbsp;·&nbsp;
**[How it works](#a-promise-becomes-an-operational-object)** &nbsp;·&nbsp;
**[Architecture](#architecture--nightingale)** &nbsp;·&nbsp;
**[Quickstart](#quickstart)** &nbsp;·&nbsp;
**[Safety](#clinical-safety--governance)** &nbsp;·&nbsp;
**[Roadmap](#roadmap)**

</div>

<br>

Relay is an agentic operations platform for inpatient nursing. Its core idea: a promise made out
loud at the bedside, like *"blood work every morning," "we'll adjust her blood-pressure medicines based
on the kidneys," "I'll call your daughter every evening"*, becomes an **accountable operational
object** with an owner, a schedule, and a trigger, continuously checked against the patient's
changing chart. When the data and the promises intersect (a creatinine rise meets a spoken
commitment to review renal dosing), Relay's agents propose the nursing action, a deterministic
policy gate tiers or blocks it, and the charge nurse approves it. Every step lands in an immutable
audit trail.

The product itself is **the plan, the sheet, and the handoff**: the prioritized shift huddle, the
escalation the nurse approves, the printed assignment sheet, and the SBAR. The on-screen console is
deliberately named the **Glass Brain**: it is the observability layer for auditing what the agents
decided.

<img src="docs/assets/divider.svg" alt="" width="100%">

## The console, in one frame

<div align="center">

<img src="docs/assets/console.png" alt="The Glass Brain console during an active escalation: bed B7 deteriorating, two Tier-2 proposals awaiting charge-RN approval, the spoken commitment chain linked to live chart evidence." width="100%">

<sub>An escalation in progress. Surveillance has flagged bed B7 ahead of the alarm threshold; a rising
creatinine has activated the spoken commitment to review blood-pressure medicines; both proposals
wait at Tier 2 for the charge nurse. Every card carries its evidence. All patients synthetic.</sub>

</div>

## Why inpatient nursing

Deterioration on general wards is a slope, not a threshold: most patients who arrest showed
observable decline hours earlier, and threshold-based scores fire late by design. At the same time,
nurses spend a large fraction of every shift feeding documentation systems instead of watching
patients. Relay attacks both: trend-based surveillance that flags deterioration *ahead* of the
alarm threshold, and conversation-derived task tracking that stops promises from silently expiring.

Relay proposes nursing actions and escalations only. It never diagnoses, prescribes, or enters
provider orders.

## A promise becomes an operational object

<img src="docs/assets/pipeline.svg" alt="The commitment lifecycle: a quote spoken at the bedside becomes a commitment with an owner, schedule, and trigger; evidence is checked against the live chart; the deterministic gate tiers the proposal; a human approves; the audit trail records everything." width="100%">

A sentence spoken during admission is extracted into a commitment with an owner, a schedule, and a
trigger. From that moment it is checked against the patient's live chart. When evidence and
commitment intersect, an agent raises a proposal; the gate assigns it an approval tier or blocks
it; a licensed human disposes; the audit trail records the whole chain, quote to signature.

## Six agents

<img src="docs/assets/agents.svg" alt="The six agents: Surveillance watches deterioration trends; Workflow watches commitment schedules and medication timing; Coordination handles cross-role actions; Staffing balances acuity-weighted assignments; Discharge tracks barriers and readiness; the Orchestrator arbitrates, ranks, and produces the huddle plan and SBAR." width="100%">

On every mutation of unit state, all six agents re-evaluate the unit. They **propose; they cannot
act**. Each agent is a pure function over a snapshot of the ontology: same state in, same
conclusions out, which is what makes the replay tests possible. In detail:

- **Surveillance** scores every vitals sample with a NEWS2-style partial early-warning score
  (respiratory rate, SpO2, temperature, systolic blood pressure, heart rate, plus supplemental
  oxygen), then fits least-squares slopes over a trailing three-hour window and combines them into
  a single deterioration index. A *trend watch* fires when the index reaches 1.5 with a score of
  at least 4, hours before the alarm threshold of 8; a *rapid-response escalation* fires at score
  8, or at index 3 with score 6. Trend evaluation refuses to conclude anything from fewer than six
  samples spanning ninety minutes, and repeat crossings while an escalation is pending are
  suppressed and recorded as suppressed.
- **Workflow** runs the commitment lifecycle. Scheduled commitments transition on evidence: a
  daily-0600 lab commitment is marked done when the morning results actually appear in the chart,
  an each-shift commitment becomes due at 09:00 and overdue at 11:00, and every transition is
  audited. Triggered commitments arm on their spoken condition: when consecutive creatinine draws
  rise by 0.1 mg/dL or more, the renal medication review promise activates and Workflow proposes
  holding the next dose pending provider review, citing both the lab pair and the original quote.
- **Coordination** watches for approved actions and closes the loop across roles. When an
  escalation or medication hold is approved, it proposes paging the accountable roles (provider,
  pharmacy, case management), folding related communication commitments (the promised family
  update) into the evidence. Each approval is coordinated exactly once, keyed by proposal id.
- **Staffing** solves the assignment problem whenever a patient escalates. Load is
  acuity-weighted (plus 3 for one-to-one observation, plus 2 for an escalated patient) and the
  solver minimizes, in order: the maximum nurse load, the standard deviation across nurses, and
  the number of handoffs, under two hard constraints, nurse-patient ratio caps and
  infusion-certification matching. It emits the policy-compliant plan alongside an unconstrained
  comparison plan that the gate visibly blocks, so the cost of the constraints is inspectable.
  Every report includes before/after load spread and solve time.
- **Discharge** tracks each patient's discharge barriers and re-forecasts readiness when evidence
  moves: the same creatinine rise that activates the medication review also worsens the acute
  kidney injury barrier and pushes the discharge estimate later.
- **Orchestrator** arbitrates. It ranks the huddle by escalation bucket first, then early-warning
  score, then acuity within the bucket, attaches the evidence trail to every item, folds in the
  staffing report, and drafts the per-patient SBAR from the live vitals, labs, and commitments.

Beyond proposals, every rule that fires writes a **decision record** with the rule id and its
evidence references, so the agent's reasoning is auditable even when no action was warranted.

## The gate

<img src="docs/assets/gate.svg" alt="Every proposal passes a deterministic, non-LLM policy gate: Tier 0 auto, Tier 1 notify, Tier 2 charge-RN approval, Tier 3 two-signer. Hard invariants (ratio caps, infusion-certification matching, med actions framed only as hold-pending-provider-review) block violating proposals outright with no override affordance." width="100%">

The gate is deterministic code; no language model participates in it. Hard invariants block
violating proposals outright, visibly, with the reason attached; the interface renders no override
affordance and the API refuses.

<img src="docs/assets/divider.svg" alt="" width="100%">

## Architecture: NIGHTINGALE

The runtime (`server/`) has three strictly separated layers; the separation is the product claim:

| Layer | Responsibility |
|---|---|
| **Ontology store** | The live state of the unit: patients, nurses, assignments, commitments, vitals and lab streams, proposals, audit. Mutated only by ingestion events and approved actions. |
| **Agent engine** | On every mutation, the six agents evaluate the unit and raise proposals; the gate tiers or blocks; the executor applies only what passed both the gate and human approval. |
| **Ingestion** | Data enters the ontology through an adapter interface. In this repository the adapter is Scenario Replay. In production it is an EHR/device feed (HL7v2/FHIR ADT, vitals telemetry, eMAR); the engine is unchanged by the swap. |

### The ontology store

The ontology is the single source of truth for the unit, held as one typed state tree:

- **Patients**, each carrying conditions, home medications, allergies, acuity, discharge barriers,
  bed, and assigned nurse, plus their live derived state: current vitals, a trailing window of
  recent vitals and labs, the computed early-warning score and its trend direction, and a status
  of `stable`, `watch`, `escalated`, or `recovering`.
- **Nurses** with their operational competencies: maximum safe patient ratio and infusion (drip)
  certification, the two facts the staffing constraints and the gate invariants are checked
  against.
- **Commitments**, the conversation-derived promises: the verbatim quote, its kind, the owning
  role, a schedule or trigger, and a lifecycle status (`active`, `due`, `overdue`, `done`,
  `escalated`) whose every transition is written to the audit trail.
- **Proposals, decision records, alerts, and audit entries**, the agents' entire output surface,
  plus the current huddle plan and SBAR draft.

Three disciplines make it trustworthy. First, there is exactly one mutation surface: a small set
of typed store methods called only by ingestion and by the executor after gate and human approval;
agents receive deep-cloned snapshots and are physically unable to write. Second, every mutation
bumps a monotonic sequence number, so the console can poll cheaply and every proposal, decision,
and audit entry is stamped with the sequence and sim-time at which it happened, giving a total
order over everything the system ever did. Third, derived facts are recomputed at ingestion (the
early-warning score and trend on every vitals sample), never cached ahead of the data, so state
can never disagree with the observations that produced it.

Language models are used in exactly three places (extracting commitments from admission
transcripts, narrating the huddle plan, and drafting the SBAR) and their output is **language,
never action**. An LLM cannot touch the gate, the ontology, or the approval flow. Prewarmed
outputs in `data/cache/` serve as the default and the fallback; live regeneration is optional.

## Scenario Replay

You cannot develop or evaluate a unit-operations system against a live hospital, so Relay ships
with a deterministic scenario layer: synthetic patient trajectories are injected into the runtime
as timestamped observations, exactly as a live feed would deliver them. The agents cannot tell the
difference: every detection in a replay *emerges* from the same rules that would run in
production, and the test suite asserts this by replaying the stream and checking what the agents
concluded. Replay controls: play, pause, step, seek (fast-forwards through every intermediate
sample), reset.

The bundled scenario is an eight-bed medical-surgical census built from the
[synthetic-ambient-fhir-25 dataset](data/raw/README.md) (Abridge; fully synthetic patients): real
synthetic charts, a real admission conversation, and a real recorded deterioration trajectory.
Every fact in the census carries a provenance label: `dataset` (verbatim from the source record),
`derived` (deterministically transformed, with the transform documented), or `synthetic`
(authored for the scenario). The labels live in the fixtures and travel with the evidence trail.

The replay is not the only way in. The same ingestion surface accepts live cases at runtime:
`POST /api/patients` admits a patient mid-run (bed and nurse assigned deterministically) and
`POST /api/patients/:id/vitals` streams observations. A case created this minute flows through
the identical agent path as the bundled scenario, from first sample to escalation proposal.

## Quickstart

```bash
npm ci
npm run build:data      # rebuild data/processed/unit.json from the raw dataset
npm run dev:server      # NIGHTINGALE runtime on :4601
npm run dev:web         # Glass Brain on :5173 (proxies /api to :4601)
npm test                # engine test suite, including the emergent-behavior replay tests
```

Optional, for live language generation: create `.env` at the repo root with
`ANTHROPIC_API_KEY=...`. Without it, Relay runs at full quality on prewarmed outputs.

<img src="docs/assets/divider.svg" alt="" width="100%">

## Clinical safety & governance

<details>
<summary><strong>Is this clinical decision support or autonomous care?</strong></summary>
<br>

Decision support, scoped to nursing operations. Relay detects, proposes, and routes for approval.
It does not diagnose, prescribe, enter orders, or take any patient-facing action without a
licensed human approving it.
</details>

<details>
<summary><strong>Can the language model bypass the safety controls?</strong></summary>
<br>

No, structurally. LLM output is confined to narrative text and extraction proposals. The gate is
deterministic code; approval authority is human; the executor only applies actions that passed
both.
</details>

<details>
<summary><strong>What about missing or stale data?</strong></summary>
<br>

Observations carry timestamps; trend evaluation requires a minimum sample window before it will
conclude anything, and the agents do not interpolate through gaps. Insufficient evidence is a
first-class state, not a guess.
</details>

<details>
<summary><strong>Is the early-warning score NEWS2?</strong></summary>
<br>

No, and Relay does not claim it is. It is a NEWS2-style partial score computed from the available
fields (RR, SpO2, temperature, blood pressure, heart rate, supplemental oxygen); consciousness
level is not measured. It is labeled accordingly in the interface.
</details>

<details>
<summary><strong>How is alarm fatigue handled?</strong></summary>
<br>

Trend watches require both a sustained slope and an elevated score; alerts deduplicate per
patient; repeat crossings while an escalation is pending are suppressed and marked as such rather
than re-alerting.
</details>

<details>
<summary><strong>Where does patient data go?</strong></summary>
<br>

Nowhere: everything in this repository is synthetic. In a production deployment,
conversation-derived and chart data would remain inside the covered entity's environment, with
vendor agreements governing any model API usage; nothing here is used for model training.
</details>

<details>
<summary><strong>Who can approve what?</strong></summary>
<br>

Tier 2 requires the charge nurse; Tier 3 requires a second signer. Blocked proposals cannot be
approved by anyone; the interface renders no affordance and the API refuses.
</details>

## Roadmap

- Ingestion adapters for live sources: FHIR subscriptions/ADT, device telemetry, eMAR events,
  replacing Scenario Replay in place.
- Ambient audio at the bedside as the upstream source for commitment extraction, building on the
  same transcript interface the current pipeline consumes.
- Constraint-programming assignment solver as a service (the in-process solver's contracts are
  already isolated).
- Voice-first interaction for the huddle and escalation flows; the Glass Brain remains the audit
  surface.

## Repository layout

```
shared/   TypeScript contracts shared by runtime and console
server/   NIGHTINGALE runtime: ontology, agents, gate, executor, Scenario Replay, REST API
web/      Glass Brain observability console (Vite + React)
data/     raw dataset (synthetic), census pipeline, processed fixtures, prewarmed outputs
```

<br>

<div align="center">

<img src="docs/assets/divider.svg" alt="" width="100%">

<sub><code>RELAY · UNIT OPERATIONS · LLMS PROPOSE · THE GATE DISPOSES · A NURSE DECIDES</code></sub>

</div>
