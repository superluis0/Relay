import { useEffect, useMemo, useState } from "react";

import { ActionQueue } from "./components/ActionQueue";
import { AssignmentSheet } from "./components/AssignmentSheet";
import { AuditLog } from "./components/AuditLog";
import { CommandBar } from "./components/CommandBar";
import { HuddleView } from "./components/HuddleView";
import { PatientFocus } from "./components/PatientFocus";
import { SbarPanel } from "./components/SbarPanel";
import { UnitBoard } from "./components/UnitBoard";
import { buildMockSnapshot } from "./dev/mockSnapshot";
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
  const [highlightProposal, setHighlightProposal] = useState<string | null>(null);
  const [huddlePlan, setHuddlePlan] = useState(snapshot?.huddle);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [llmAvailable, setLlmAvailable] = useState(false);

  // Default selection: highest EWS patient once snapshot arrives.
  useEffect(() => {
    if (!snapshot) return;
    setHuddlePlan(snapshot.huddle);
    if (selectedId && snapshot.patients.some((p) => p.id === selectedId)) return;
    const best = [...snapshot.patients].sort((a, b) => b.ews - a.ews)[0];
    setSelectedId(best?.id ?? null);
  }, [snapshot, selectedId]);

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
      setHuddlePlan(snapshot?.huddle ?? buildMockSnapshot().huddle);
    } catch (err) {
      setHuddlePlan(snapshot?.huddle ?? buildMockSnapshot().huddle);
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
        hasSbar={Boolean(snapshot.sbar)}
        onOpenHuddle={() => void openHuddle()}
        onOpenSbar={() => setSbarOpen(true)}
        onCommandError={setCommandError}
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
          selectedId={selectedId}
          onSelect={setSelectedId}
        />

        <PatientFocus
          patient={selected}
          nurses={snapshot.nurses}
          commitments={snapshot.commitments}
          proposals={snapshot.proposals}
          decisions={snapshot.decisions}
          onOpenProposal={onOpenProposal}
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
