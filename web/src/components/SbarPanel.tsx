import { useEffect, useRef, useState } from "react";
import type { PatientLive, SbarDraft } from "@relay/shared";
import { Sparkles, X } from "lucide-react";

import { formatSimClock, formatSimDate } from "../lib/format";
import { useDialogA11y } from "../lib/useDialogA11y";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface SbarPanelProps {
  open: boolean;
  onClose: () => void;
  /** The runtime-drafted SBAR (escalation flow), when one exists. */
  sbar: SbarDraft | null;
  patients: PatientLive[];
  focalId: string | null;
  simTime: string;
  llmAvailable?: boolean;
  source?: DataSource;
  onCommandError?: (message: string) => void;
}

const SECTIONS: { key: keyof Omit<SbarDraft, "source">; label: string; letter: string }[] = [
  { key: "situation", label: "Situation", letter: "S" },
  { key: "background", label: "Background", letter: "B" },
  { key: "assessment", label: "Assessment", letter: "A" },
  { key: "recommendation", label: "Recommendation", letter: "R" },
];

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

function isSbarDraft(value: unknown): value is SbarDraft {
  return Boolean(
    value &&
      typeof value === "object" &&
      "situation" in value &&
      "recommendation" in value,
  );
}

/**
 * The SBAR as a usable clinical document — patient banner, the four sections,
 * and a drafting provenance footer — for any patient on the unit.
 */
export function SbarPanel({
  open,
  onClose,
  sbar,
  patients,
  focalId,
  simTime,
  llmAvailable = false,
  source = "preview",
  onCommandError,
}: SbarPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SbarDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  useDialogA11y(open, onClose, panelRef);

  // Default the picker to the focal patient each time the panel opens.
  useEffect(() => {
    if (open) setSelectedId(focalId);
  }, [open, focalId]);

  const selected = patients.find((p) => p.id === selectedId) ?? null;
  const escalatedDraftApplies = Boolean(sbar && selected?.status === "escalated");

  useEffect(() => {
    if (!open || !selected) return;
    if (escalatedDraftApplies) {
      setDraft(sbar);
      return;
    }
    if (source === "preview") {
      setDraft(sbar ?? null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void commands
      .fetchSbarFor(source, selected.id)
      .then((result) => {
        if (!cancelled && isSbarDraft(result)) setDraft(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          onCommandError?.(commandErrorMessage(err, "SBAR draft failed"));
          setDraft(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selected?.id, escalatedDraftApplies, sbar, source]);

  if (!open) return null;

  const onRegenerate = () => {
    if (regenerating) return;
    setRegenerating(true);
    void commands
      .regenerateSbar(source)
      .then((result) => {
        if (isSbarDraft(result)) setDraft(result);
      })
      .catch((err: unknown) => {
        onCommandError?.(commandErrorMessage(err, "SBAR regeneration failed"));
      })
      .finally(() => setRegenerating(false));
  };

  return (
    <div
      className="modal-backdrop modal-backdrop-right print:hidden"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="modal-panel modal-panel-right"
        role="dialog"
        aria-modal="true"
        aria-label="SBAR handoff"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-panel-header flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-50">SBAR handoff</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <select
                className="bookmark-select"
                aria-label="Patient"
                value={selectedId ?? ""}
                disabled={source === "preview"}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {[...patients]
                  .sort((a, b) => a.bed.localeCompare(b.bed, undefined, { numeric: true }))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.bed} · {p.name}
                    </option>
                  ))}
              </select>
              {draft && <span className="chip chip-source">{draft.source}</span>}
              {llmAvailable && escalatedDraftApplies && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={regenerating}
                  onClick={onRegenerate}
                  aria-busy={regenerating}
                >
                  <Sparkles size={14} />
                  {regenerating ? "Generating…" : "Regenerate live"}
                </button>
              )}
            </div>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="modal-panel-body overflow-y-auto px-4 py-3">
          {selected && (
            <div className="sbar-banner">
              <p className="sbar-banner-name">
                <span className="tabular-nums text-zinc-400">{selected.bed}</span> {selected.name}
              </p>
              <p className="sbar-banner-meta">
                {selected.age}
                {selected.sex === "female" ? "F" : "M"} · {selected.admitReason.value}
              </p>
              {selected.allergies.length > 0 && (
                <p className="sbar-banner-allergies">
                  Allergies:{" "}
                  {selected.allergies.map((a) => a.value).join(", ")}
                </p>
              )}
            </div>
          )}

          {loading && <p className="text-[11px] text-zinc-500">Drafting…</p>}
          {!loading && !draft && (
            <p className="text-[11px] text-zinc-500">No handoff draft available.</p>
          )}
          {!loading &&
            draft &&
            SECTIONS.map(({ key, label, letter }) => (
              <section key={key} className="sbar-section">
                <div className="sbar-letter" aria-hidden="true">
                  {letter}
                </div>
                <div className="min-w-0">
                  <h3 className="sbar-section-title">{label}</h3>
                  <p className="text-sm leading-relaxed text-zinc-300">{draft[key]}</p>
                </div>
              </section>
            ))}

          {draft && (
            <p className="sbar-footer">
              Drafted by NIGHTINGALE · {formatSimDate(simTime)} {formatSimClock(simTime)} · pending
              RN review
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
