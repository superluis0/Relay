import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentId, PatientLive } from "@relay/shared";

import { AgentDetail } from "./components/AgentDetail";
import { AssignmentSheet } from "./components/AssignmentSheet";
import { AttentionRail } from "./components/AttentionRail";
import { CommandBar } from "./components/CommandBar";
import { FloorRail } from "./components/FloorRail";
import { HuddleView } from "./components/HuddleView";
import { PatientFocus } from "./components/PatientFocus";
import { SbarPanel } from "./components/SbarPanel";
import { buildPreviewSnapshot } from "./dev/previewSnapshot";
import { commands } from "./state/commands";
import { useUnitState } from "./state/useUnitState";

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

/** Auto-follow priority: escalated, then watch, then early-warning score, then acuity. */
function focalPriority(patient: PatientLive): number {
  const statusRank =
    patient.status === "escalated" ? 3 : patient.status === "watch" ? 2 : 1;
  return statusRank * 10_000 + patient.ews * 100 + patient.acuity;
}

export default function App() {
  const { snapshot, source } = useUnitState();
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [huddleOpen, setHuddleOpen] = useState(false);
  const [sbarOpen, setSbarOpen] = useState(false);
  const [openAgent, setOpenAgent] = useState<AgentId | null>(null);
  const [highlightProposal, setHighlightProposal] = useState<string | null>(null);
  const [huddlePlan, setHuddlePlan] = useState(snapshot?.huddle);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [llmAvailable, setLlmAvailable] = useState(false);

  /** Auto-play once per runId in live mode at the first bookmark (fresh run). */
  const autoPlayedRunRef = useRef<string | null>(null);

  useEffect(() => {
    if (!snapshot) return;
    setHuddlePlan(snapshot.huddle);
    if (pinnedId && !snapshot.patients.some((p) => p.id === pinnedId)) {
      setPinnedId(null);
    }
  }, [snapshot, pinnedId]);

  // LIVE ambient drift: play once at speed 2 when a fresh run lands.
  useEffect(() => {
    if (source !== "live" || !snapshot) return;
    if (autoPlayedRunRef.current === snapshot.runId) return;

    const { scenario, runId } = snapshot;
    const firstBookmark = scenario.bookmarks[0];
    if (!firstBookmark) {
      autoPlayedRunRef.current = runId;
      return;
    }
    if (scenario.playing || scenario.simTime !== firstBookmark.simTime) {
      autoPlayedRunRef.current = runId;
      return;
    }
    autoPlayedRunRef.current = runId;
    void commands.play("live", { speed: 2 }).catch((err: unknown) => {
      setCommandError(commandErrorMessage(err, "Auto-play failed"));
    });
  }, [snapshot, source]);

  // Probe language-service availability once on mount (live mode only).
  useEffect(() => {
    let cancelled = false;
    void commands
      .llmStatus(source)
      .then((status) => {
        if (!cancelled) setLlmAvailable(status.available);
      })
      .catch(() => {
        if (!cancelled) setLlmAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  // Auto-hide command error notice after 5 seconds.
  useEffect(() => {
    if (!commandError) return;
    const timer = window.setTimeout(() => setCommandError(null), 5000);
    return () => window.clearTimeout(timer);
  }, [commandError]);

  // Focus follows risk unless the operator has pinned a patient.
  const focal = useMemo(() => {
    if (!snapshot) return null;
    if (pinnedId) {
      const pinned = snapshot.patients.find((p) => p.id === pinnedId);
      if (pinned) return pinned;
    }
    return [...snapshot.patients].sort((a, b) => focalPriority(b) - focalPriority(a))[0] ?? null;
  }, [snapshot, pinnedId]);

  const openHuddle = async () => {
    setHuddleOpen(true);
    try {
      const result = await commands.huddle(source);
      if (result && typeof result === "object") {
        setHuddlePlan(result as typeof huddlePlan);
        return;
      }
      setHuddlePlan(snapshot?.huddle ?? buildPreviewSnapshot().huddle);
    } catch (err) {
      setHuddlePlan(snapshot?.huddle ?? buildPreviewSnapshot().huddle);
      setCommandError(commandErrorMessage(err, "Huddle failed"));
    }
  };

  const onPrint = () => {
    window.print();
  };

  /** Pointer semantics: reviewing a proposal means focusing its patient. */
  const onFocusProposal = (id: string) => {
    const proposal = snapshot?.proposals.find((p) => p.id === id);
    if (proposal?.patientId) setPinnedId(proposal.patientId);
    setHighlightProposal(id);
    window.setTimeout(() => {
      document
        .getElementById(`proposal-${id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 80);
  };

  if (!snapshot) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--bg)] text-zinc-400">
        <p className="text-sm">Connecting to unit state…</p>
      </div>
    );
  }

  const unitName = snapshot.unitName;

  return (
    <div className="app-shell">
      <CommandBar
        unitName={unitName}
        runId={snapshot.runId}
        source={source}
        scenario={snapshot.scenario}
        patients={snapshot.patients}
        nurses={snapshot.nurses}
        proposals={snapshot.proposals}
        decisions={snapshot.decisions}
        hasSbar={Boolean(snapshot.sbar)}
        onOpenHuddle={() => void openHuddle()}
        onOpenSbar={() => setSbarOpen(true)}
        onOpenAgent={setOpenAgent}
        onCommandError={setCommandError}
      />

      {commandError && (
        <div className="command-error-notice print:hidden" role="alert" title={commandError}>
          {commandError}
        </div>
      )}

      <div className="app-grid print:hidden">
        <FloorRail
          patients={snapshot.patients}
          nurses={snapshot.nurses}
          proposals={snapshot.proposals}
          focalId={focal?.id ?? null}
          pinnedId={pinnedId}
          onPin={setPinnedId}
        />

        <PatientFocus
          patient={focal}
          nurses={snapshot.nurses}
          commitments={snapshot.commitments}
          proposals={snapshot.proposals}
          pinned={Boolean(pinnedId)}
          highlightProposal={highlightProposal}
          source={source}
          onUnpin={() => setPinnedId(null)}
          onOpenProposal={onFocusProposal}
          onCommandError={setCommandError}
        />

        <AttentionRail
          proposals={snapshot.proposals}
          patients={snapshot.patients}
          decisions={snapshot.decisions}
          commitments={snapshot.commitments}
          audit={snapshot.audit}
          focalPatient={focal}
          simTime={snapshot.scenario.simTime}
          source={source}
          onFocusProposal={onFocusProposal}
          onSelectPatient={setPinnedId}
          onCommandError={setCommandError}
        />
      </div>

      <HuddleView
        open={huddleOpen}
        onClose={() => setHuddleOpen(false)}
        huddle={huddlePlan}
        patients={snapshot.patients}
        nurses={snapshot.nurses}
        unitName={unitName}
        simTime={snapshot.scenario.simTime}
        onPrint={onPrint}
        llmAvailable={llmAvailable}
        source={source}
        onHuddleUpdated={setHuddlePlan}
        onCommandError={setCommandError}
      />

      <SbarPanel
        open={sbarOpen}
        onClose={() => setSbarOpen(false)}
        sbar={snapshot.sbar ?? null}
        patients={snapshot.patients}
        focalId={focal?.id ?? null}
        simTime={snapshot.scenario.simTime}
        llmAvailable={llmAvailable}
        source={source}
        onCommandError={setCommandError}
      />

      <AgentDetail
        agent={openAgent}
        decisions={snapshot.decisions}
        proposals={snapshot.proposals}
        patients={snapshot.patients}
        commitments={snapshot.commitments}
        onClose={() => setOpenAgent(null)}
        onOpenProposal={onFocusProposal}
        onSelectPatient={setPinnedId}
      />

      <AssignmentSheet
        unitName={unitName}
        simTime={snapshot.scenario.simTime}
        nurses={snapshot.nurses}
        patients={snapshot.patients}
        huddle={huddlePlan}
      />
    </div>
  );
}
