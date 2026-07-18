import type { Provenance } from "@relay/shared";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";

const PROVENANCE_CLASS: Record<Provenance, string> = {
  dataset: "chip-prov-dataset",
  derived: "chip-prov-derived",
  synthetic: "chip-prov-synthetic",
};

export function ProvenanceChip({ provenance }: { provenance: Provenance }) {
  return (
    <span className={`chip ${PROVENANCE_CLASS[provenance]}`}>{provenance}</span>
  );
}

const STATUS_CLASS: Record<string, string> = {
  stable: "status-stable",
  watch: "status-watch",
  escalated: "status-escalated",
  recovering: "status-recovering",
};

export function StatusAccent({ status }: { status: string }) {
  return <span className={`status-dot ${STATUS_CLASS[status] ?? "status-stable"}`} title={status} />;
}

export function AcuityChip({ acuity }: { acuity: number }) {
  return (
    <span className="chip chip-acuity tabular-nums" title="Nursing acuity">
      A{acuity}
    </span>
  );
}

export function EwsBadge({
  ews,
  trend,
}: {
  ews: number;
  trend: "rising" | "stable" | "falling";
}) {
  const TrendIcon = trend === "rising" ? ArrowUp : trend === "falling" ? ArrowDown : ArrowRight;
  const trendClass =
    trend === "rising" ? "ews-rising" : trend === "falling" ? "ews-falling" : "ews-stable";
  return (
    <span className={`ews-badge ${trendClass} tabular-nums`}>
      <span className="font-semibold">{ews}</span>
      <TrendIcon size={12} strokeWidth={2.5} aria-label={trend} />
    </span>
  );
}

export function OwnerChip({ owner }: { owner: string }) {
  return <span className="chip chip-owner">{owner}</span>;
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`status-pill status-pill-${status}`}>{status}</span>;
}

export function TierBadge({ tier }: { tier: number }) {
  return <span className="chip chip-tier tabular-nums">T{tier}</span>;
}
