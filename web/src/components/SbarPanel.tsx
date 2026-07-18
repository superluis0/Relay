import { useRef } from "react";
import type { SbarDraft } from "@relay/shared";
import { X } from "lucide-react";

import { useDialogA11y } from "../lib/useDialogA11y";

interface SbarPanelProps {
  open: boolean;
  onClose: () => void;
  sbar: SbarDraft;
}

const SECTIONS: { key: keyof Omit<SbarDraft, "source">; label: string }[] = [
  { key: "situation", label: "Situation" },
  { key: "background", label: "Background" },
  { key: "assessment", label: "Assessment" },
  { key: "recommendation", label: "Recommendation" },
];

export function SbarPanel({ open, onClose, sbar }: SbarPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, panelRef);

  if (!open) return null;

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
            <span className="chip chip-source mt-1">{sbar.source}</span>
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
