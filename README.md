# Relay

**Ambient AI turned the clinical conversation into a note. Relay turns it into the running of the unit.**

Relay is an agentic operations platform for inpatient nursing. Its core idea: a promise made out
loud at the bedside — *"blood work every morning," "we'll adjust her blood-pressure medicines based
on the kidneys," "I'll call your daughter every evening"* — becomes an **accountable operational
object** with an owner, a schedule, and a trigger, continuously checked against the patient's
changing chart. When the data and the promises intersect (a creatinine rise meets a spoken
commitment to review renal dosing), Relay's agents propose the nursing action, a deterministic
policy gate tiers or blocks it, and the charge nurse approves it. Every step lands in an immutable
audit trail.

The on-screen console is deliberately named the **Glass Brain**: it is the observability layer for
auditing what the agents decided. The product itself is the plan, the sheet, and the handoff — the
prioritized shift huddle, the escalation the nurse approves, the printed assignment sheet, and the
SBAR.

## Why inpatient nursing

Deterioration on general wards is a slope, not a threshold: most patients who arrest showed
observable decline hours earlier, and threshold-based scores fire late by design. At the same time,
nurses spend a large fraction of every shift feeding documentation systems instead of watching
patients. Relay attacks both: trend-based surveillance that flags deterioration *ahead* of the
alarm threshold, and conversation-derived task tracking that stops promises from silently expiring.
Relay proposes nursing actions and escalations only — it never diagnoses, prescribes, or enters
provider orders.

## Architecture — NIGHTINGALE

The runtime (`server/`) has three strictly separated layers; the separation is the product claim:

1. **Ontology store** — the live state of the unit: patients, nurses, assignments, commitments,
   vitals and lab streams, proposals, audit. Mutated only by ingestion events and approved actions.
2. **Agent engine** — on every mutation, six deterministic agents evaluate the unit:

   | Agent | Watches for |
   |---|---|
   | Surveillance | Deterioration trends (slope over a trailing window) ahead of the early-warning alarm threshold |
   | Workflow | Commitment schedules and triggers; overdue nursing care; medication timing |
   | Coordination | Cross-role actions: pharmacy, provider, dietary, case management, transport |
   | Staffing | Acuity-weighted assignment balance (greedy + local-search solver) under ratio and competency constraints |
   | Discharge | Barrier tracking and readiness re-forecasting |
   | Orchestrator | Arbitration between agents, priority ranking, the huddle plan, the SBAR |

   Agents **propose**; they cannot act. Every proposal passes a deterministic, non-LLM **policy
   gate**: Tier 0 auto / Tier 1 notify / Tier 2 charge-RN approval / Tier 3 two-signer. Hard
   invariants (nurse-patient ratio caps, infusion-certification matching, med actions framed only
   as hold-pending-provider-review) block violating proposals outright, visibly, with the reason
   attached — there is no override affordance.
3. **Ingestion** — data enters the ontology through an adapter interface. In this repository the
   adapter is **Scenario Replay** (below). In production it is an EHR/device feed (HL7v2/FHIR ADT,
   vitals telemetry, eMAR); the engine is unchanged by the swap.

Language models are used in exactly three places — extracting commitments from admission
transcripts, narrating the huddle plan, and drafting the SBAR — and their output is **language,
never action**. An LLM cannot touch the gate, the ontology, or the approval flow. Prewarmed
outputs in `data/cache/` serve as the default and the fallback; live regeneration is optional.

## Scenario Replay

You cannot develop or evaluate a unit-operations system against a live hospital, so Relay ships
with a deterministic scenario layer: synthetic patient trajectories are injected into the runtime
as timestamped observations, exactly as a live feed would deliver them. The agents cannot tell the
difference — every detection in a replay *emerges* from the same rules that would run in
production, and the test suite asserts this by replaying the stream and checking what the agents
concluded. Replay controls: play, pause, step, seek (fast-forwards through every intermediate
sample), reset.

The bundled scenario is an eight-bed medical-surgical census built from the
[synthetic-ambient-fhir-25 dataset](data/raw/README.md) (Abridge; fully synthetic patients): real
synthetic charts, a real admission conversation, and a real recorded deterioration trajectory.
Every fact in the census carries a provenance label — `dataset` (verbatim from the source record),
`derived` (deterministically transformed, with the transform documented), or `synthetic`
(authored for the scenario). The Glass Brain displays these labels on every card.

## Quickstart

```bash
npm ci
npm run build:data      # rebuild data/processed/unit.json from the raw dataset
npm run dev:server      # NIGHTINGALE runtime on :4601
npm run dev:web         # Glass Brain on :5173 (proxies /api to :4601)
npm test                # engine test suite, including the emergent-behavior replay tests
```

Optional — live language generation: create `.env` at the repo root with
`ANTHROPIC_API_KEY=...`. Without it, Relay runs at full quality on prewarmed outputs.

## Clinical safety & governance

**Is this clinical decision support or autonomous care?** Decision support, scoped to nursing
operations. Relay detects, proposes, and routes for approval. It does not diagnose, prescribe,
enter orders, or take any patient-facing action without a licensed human approving it.

**Can the language model bypass the safety controls?** No — structurally. LLM output is confined
to narrative text and extraction proposals. The gate is deterministic code; approval authority is
human; the executor only applies actions that passed both.

**What about missing or stale data?** Observations carry timestamps; trend evaluation requires a
minimum sample window before it will conclude anything, and the agents do not interpolate through
gaps. Insufficient evidence is a first-class state, not a guess.

**Is the early-warning score NEWS2?** No, and Relay does not claim it is. It is a NEWS2-style
partial score computed from the available fields (RR, SpO2, temperature, blood pressure, heart
rate, supplemental oxygen); consciousness level is not measured. It is labeled accordingly in the
interface.

**How is alarm fatigue handled?** Trend watches require both a sustained slope and an elevated
score; alerts deduplicate per patient; repeat crossings while an escalation is pending are
suppressed and marked as such rather than re-alerting.

**Where does patient data go?** Nowhere: everything in this repository is synthetic. In a
production deployment, conversation-derived and chart data would remain inside the covered
entity's environment, with vendor agreements governing any model API usage; nothing here is used
for model training.

**Who can approve what?** Tier 2 requires the charge nurse; Tier 3 requires a second signer.
Blocked proposals cannot be approved by anyone — the interface renders no affordance and the API
refuses.

## Roadmap

- Ingestion adapters for live sources: FHIR subscriptions/ADT, device telemetry, eMAR events —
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
