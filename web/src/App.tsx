import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentId } from "@relay/shared";

import { ActionQueue } from "./components/ActionQueue";
import { AgentDetail } from "./components/AgentDetail";
import { AgentMesh } from "./components/AgentMesh";
import { AssignmentSheet } from "./components/AssignmentSheet";
import { AuditLog } from "./components/AuditLog";
import { CommandBar } from "./components/CommandBar";
import { HuddleView } from "./components/HuddleView";
import { PatientFocus } from "./components/PatientFocus";
import { SbarPanel } from "./components/SbarPanel";
import { UnitBoard } from "./components/UnitBoard";
import { buildPreviewSnapshot } from "./dev/previewSnapshot";
import { commands } from "./state/commands";
import { useUnitState } from "./state/useUnitState";

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

export default function App() {
  const { snapshot, source } = useUnitState();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [huddleOpen, setHuddleOpen] = useState(false);
  const [sbarOpen, setSbarOpen] = useState(false);
  const [openAgent, setOpenAgent] = useState<AgentId | null>(null);
  const [highlightProposal, setHighlightProposal] = useState<string | null>(null);
  const [huddlePlan, setHuddlePlan] = useState(snapshot?.huddle);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [llmAvailable, setLlmAvailable] = useState(false);

  /** Auto-play once per runId in live mode at the first bookmark (fresh run). */
  const autoPlayedRunRef = useRef<string | null>(null);

  // Default selection: highest EWS patient once snapshot arrives.
  useEffect(() => {
    if (!snapshot) return;
    setHuddlePlan(snapshot.huddle);
    if (selectedId && snapshot.patients.some((p) => p.id === selectedId)) return;
    const best = [...snapshot.patients].sort((a, b) => b.ews - a.ews)[0];
    setSelectedId(best?.id ?? null);
  }, [snapshot, selectedId]);

  // LIVE ambient drift: play once at speed 2 when a fresh run lands.
  // Never in preview mode; once per runId; never overrides a user pause mid-run.
  useEffect(() => {
    if (source !== "live" || !snapshot) return;
    if (autoPlayedRunRef.current === snapshot.runId) return;

    const { scenario, runId } = snapshot;
    const firstBookmark = scenario.bookmarks[0];
    if (!firstBookmark) {
      autoPlayedRunRef.current = runId;
      return;
    }

    // Already playing or advanced past start — mark handled, do not auto-play.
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

  const selected = useMemo(
    () => snapshot?.patients.find((p) => p.id === selectedId) ?? null,
    [snapshot, selectedId],
  );

  const openHuddle = async () => {
    // Always open the dialog on click; plan data fills in from command / snapshot.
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

  const onOpenProposal = (id: string) => {
    setHighlightProposal(id);
    document.getElementById(`proposal-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
        hasSbar={Boolean(snapshot.sbar)}
        onOpenHuddle={() => void openHuddle()}
        onOpenSbar={() => setSbarOpen(true)}
        onCommandError={setCommandError}
      />

      <AgentMesh
        decisions={snapshot.decisions}
        proposals={snapshot.proposals}
        simTime={snapshot.scenario.simTime}
        onOpenAgent={setOpenAgent}
      />

      {commandError && (
        <div
          className="command-error-notice print:hidden"
          role="alert"
          title={commandError}
        >
          {commandError}
        </div>
      )}

      <div className="app-grid print:hidden">
        <UnitBoard
          patients={snapshot.patients}
          nurses={snapshot.nurses}
          proposals={snapshot.proposals}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onOpenProposal={onOpenProposal}
        />

        <PatientFocus
          patient={selected}
          patients={snapshot.patients}
          nurses={snapshot.nurses}
          commitments={snapshot.commitments}
          proposals={snapshot.proposals}
          decisions={snapshot.decisions}
          onOpenProposal={onOpenProposal}
          onSelectPatient={setSelectedId}
        />

        <aside className="col-panel overflow-y-auto flex flex-col">
          <ActionQueue
            proposals={snapshot.proposals}
            patients={snapshot.patients}
            source={source}
            highlightId={highlightProposal}
            onCommandError={setCommandError}
          />
          <AuditLog audit={snapshot.audit} />
        </aside>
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

      {snapshot.sbar && (
        <SbarPanel
          open={sbarOpen}
          onClose={() => setSbarOpen(false)}
          sbar={snapshot.sbar}
          llmAvailable={llmAvailable}
          source={source}
          onCommandError={setCommandError}
        />
      )}

      <AgentDetail
        agent={openAgent}
        decisions={snapshot.decisions}
        proposals={snapshot.proposals}
        patients={snapshot.patients}
        commitments={snapshot.commitments}
        onClose={() => setOpenAgent(null)}
        onOpenProposal={onOpenProposal}
        onSelectPatient={setSelectedId}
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
