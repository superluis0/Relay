import { useRef, useState } from "react";
import type { HuddlePlan, NurseFixture, PatientLive } from "@relay/shared";
import { Printer, Sparkles, X } from "lucide-react";

import { patientLabel } from "../lib/format";
import { formatSimClock, formatSimDate } from "../lib/format";
import { useDialogA11y } from "../lib/useDialogA11y";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface HuddleViewProps {
  open: boolean;
  onClose: () => void;
  huddle: HuddlePlan | undefined;
  patients: PatientLive[];
  nurses: NurseFixture[];
  unitName: string;
  simTime: string;
  onPrint: () => void;
  llmAvailable?: boolean;
  source?: DataSource;
  onHuddleUpdated?: (plan: HuddlePlan) => void;
  onCommandError?: (message: string) => void;
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

export function HuddleView({
  open,
  onClose,
  huddle,
  patients,
  nurses,
  unitName,
  simTime,
  onPrint,
  llmAvailable = false,
  source = "preview",
  onHuddleUpdated,
  onCommandError,
}: HuddleViewProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [regenerating, setRegenerating] = useState(false);
  useDialogA11y(open, onClose, panelRef);

  if (!open) return null;

  const nurseById = Object.fromEntries(nurses.map((n) => [n.id, n]));

  const onRegenerateNarrative = () => {
    if (regenerating) return;
    setRegenerating(true);
    void commands
      .regenerateHuddleNarrative(source)
      .then((result) => {
        if (result && typeof result === "object") {
          onHuddleUpdated?.(result as HuddlePlan);
        }
      })
      .catch((err: unknown) => {
        onCommandError?.(commandErrorMessage(err, "Narrative regeneration failed"));
      })
      .finally(() => {
        setRegenerating(false);
      });
  };

  return (
    <div className="modal-backdrop print:hidden" role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Shift huddle"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-panel-header flex items-start justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-50">Shift huddle</h2>
            <p className="text-[11px] text-zinc-500">
              {unitName} · {formatSimDate(simTime)} {formatSimClock(simTime)} UTC
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={onPrint}>
              <Printer size={14} />
              Print assignment sheet
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="modal-panel-body overflow-y-auto px-4 py-3 space-y-4">
          {!huddle && (
            <p className="text-sm text-zinc-500">No huddle plan in current snapshot.</p>
          )}

          {huddle && (
            <>
              <section>
                <h3 className="section-title">Ranked focus</h3>
                <ol className="space-y-2">
                  {huddle.items.map((item) => (
                    <li key={item.rank} className="huddle-item">
                      <span className="tabular-nums text-lg font-semibold text-zinc-500 w-6">
                        {item.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-zinc-100">{item.headline}</p>
                        <p className="text-xs text-zinc-400 mt-0.5">{item.why}</p>
                        <p className="text-[10px] text-zinc-600 mt-1">
                          {patientLabel(patients, item.patientId)}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {item.evidence.map((e, i) => (
                            <li key={i} className="text-[11px] text-zinc-500">
                              <span className="chip chip-evidence mr-1">{e.kind}</span>
                              {e.ref}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section>
                <h3 className="section-title">Staffing solve</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <Stat label="σ before" value={huddle.staffing.sigmaBefore.toFixed(2)} />
                  <Stat label="σ after" value={huddle.staffing.sigmaAfter.toFixed(2)} />
                  <Stat label="max load before" value={String(huddle.staffing.maxLoadBefore)} />
                  <Stat label="max load after" value={String(huddle.staffing.maxLoadAfter)} />
                  <Stat label="ratio violations" value={String(huddle.staffing.ratioViolations)} />
                  <Stat label="handoffs" value={String(huddle.staffing.handoffs)} />
                  <Stat label="solve ms" value={String(huddle.staffing.solveMs)} />
                </div>
                {huddle.staffing.moves.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {huddle.staffing.moves.map((m, i) => (
                      <li key={i} className="text-xs text-zinc-300 tabular-nums">
                        {m.bed}: {nurseById[m.from]?.name ?? m.from} →{" "}
                        {nurseById[m.to]?.name ?? m.to}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <h3 className="section-title">Assignments</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[...nurses]
                    .sort((a, b) =>
                      a.role === b.role
                        ? a.name.localeCompare(b.name)
                        : a.role === "charge"
                          ? -1
                          : 1,
                    )
                    .map((nurse) => {
                      const assigned = patients
                        .filter((p) => p.nurseId === nurse.id)
                        .sort((a, b) =>
                          a.bed.localeCompare(b.bed, undefined, { numeric: true }),
                        );
                      const load = assigned.reduce((sum, p) => sum + p.acuity, 0);
                      const movesIn = huddle.staffing.moves.filter((m) => m.to === nurse.id);
                      const movesOut = huddle.staffing.moves.filter((m) => m.from === nurse.id);
                      return (
                        <div key={nurse.id} className="assignment-group">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-zinc-100">
                              {nurse.name}
                              <span className="ml-1.5 text-[10px] uppercase tracking-wide text-zinc-500">
                                {nurse.role}
                                {nurse.dripCertified ? " · infusion" : ""}
                              </span>
                            </span>
                            <span className="tabular-nums text-xs text-zinc-400">
                              load {load}/{nurse.maxRatio}
                            </span>
                          </div>
                          <ul className="mt-1.5 space-y-0.5">
                            {assigned.map((p) => (
                              <li key={p.id} className="flex items-baseline gap-2 text-xs">
                                <span className="tabular-nums font-medium text-zinc-200">
                                  {p.bed}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-zinc-300">
                                  {p.name}
                                </span>
                                <span className="tabular-nums text-zinc-500">a{p.acuity}</span>
                              </li>
                            ))}
                            {assigned.length === 0 && (
                              <li className="text-[11px] text-zinc-600">no assigned beds</li>
                            )}
                          </ul>
                          {(movesIn.length > 0 || movesOut.length > 0) && (
                            <p className="assignment-moves">
                              {movesIn.map((m, i) => (
                                <span key={`in-${i}`} className="assignment-move-in">
                                  + {m.bed} incoming
                                </span>
                              ))}
                              {movesOut.map((m, i) => (
                                <span key={`out-${i}`} className="assignment-move-out">
                                  − {m.bed} to {nurseById[m.to]?.name ?? m.to}
                                </span>
                              ))}
                            </p>
                          )}
                        </div>
                      );
                    })}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="section-title">Narrative</h3>
                  {llmAvailable && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={regenerating}
                      onClick={onRegenerateNarrative}
                      aria-busy={regenerating}
                    >
                      <Sparkles size={14} />
                      {regenerating ? "Generating…" : "Regenerate live"}
                    </button>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-zinc-300 whitespace-pre-wrap">
                  {huddle.narrative?.trim()
                    ? huddle.narrative
                    : "Narrative not yet generated for this huddle window. Ranked items and staffing solve remain the operational source of truth."}
                </p>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-zinc-600">
                  source: {huddle.narrativeSource}
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900/50 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-zinc-600">{label}</div>
      <div className="tabular-nums text-sm font-medium text-zinc-100">{value}</div>
    </div>
  );
}
