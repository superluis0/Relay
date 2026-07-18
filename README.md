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
act**. The Staffing agent runs a greedy + local-search assignment solver under ratio and competency
constraints; Surveillance computes trend slopes over a trailing window rather than waiting for a
threshold crossing; the Orchestrator arbitrates between them and produces the huddle plan and the
SBAR.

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
