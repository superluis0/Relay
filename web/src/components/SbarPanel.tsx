import { useRef, useState } from "react";
import type { SbarDraft } from "@relay/shared";
import { Sparkles, X } from "lucide-react";

import { useDialogA11y } from "../lib/useDialogA11y";
import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface SbarPanelProps {
  open: boolean;
  onClose: () => void;
  sbar: SbarDraft;
  llmAvailable?: boolean;
  source?: DataSource;
  onCommandError?: (message: string) => void;
}

const SECTIONS: { key: keyof Omit<SbarDraft, "source">; label: string }[] = [
  { key: "situation", label: "Situation" },
  { key: "background", label: "Background" },
  { key: "assessment", label: "Assessment" },
  { key: "recommendation", label: "Recommendation" },
];

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

export function SbarPanel({
  open,
  onClose,
  sbar,
  llmAvailable = false,
  source = "preview",
  onCommandError,
}: SbarPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [regenerating, setRegenerating] = useState(false);
  useDialogA11y(open, onClose, panelRef);

  if (!open) return null;

  const onRegenerate = () => {
    if (regenerating) return;
    setRegenerating(true);
    // Ontology updates server-side; snapshot poll (~750ms) delivers the new SBAR.
    void commands
      .regenerateSbar(source)
      .catch((err: unknown) => {
        onCommandError?.(commandErrorMessage(err, "SBAR regeneration failed"));
      })
      .finally(() => {
        setRegenerating(false);
      });
  };

  return (
    <div className="modal-backdrop modal-backdrop-right print:hidden" role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        className="modal-panel modal-panel-right"
        role="dialog"
        aria-modal="true"
        aria-label="SBAR"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-panel-header flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-50">SBAR</h2>
            <div className="mt-1 flex items-center gap-2">
              <span className="chip chip-source">{sbar.source}</span>
              {llmAvailable && (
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
        <div className="modal-panel-body overflow-y-auto px-4 py-3 space-y-3">
          {SECTIONS.map(({ key, label }) => (
            <section key={key}>
              <h3 className="section-title">{label}</h3>
              <p className="text-sm leading-relaxed text-zinc-300">{sbar[key]}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
