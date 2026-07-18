import type {
  AgentId,
  DecisionRecord,
  NurseFixture,
  PatientLive,
  Proposal,
  ScenarioStatus,
} from "@relay/shared";
import { FileText, Users } from "lucide-react";

import { AGENTS } from "../lib/agents";
import type { DataSource } from "../state/commands";
import { formatSimClock } from "../lib/format";
import { RelayMark } from "./Brand";
import { OperatorDrawer } from "./OperatorDrawer";

interface CommandBarProps {
  unitName: string;
  runId: string;
  source: DataSource;
  scenario: ScenarioStatus;
  patients: PatientLive[];
  nurses: NurseFixture[];
  proposals: Proposal[];
  decisions: DecisionRecord[];
  hasSbar: boolean;
  onOpenHuddle: () => void;
  onOpenSbar: () => void;
  onOpenAgent: (agent: AgentId) => void;
  onCommandError?: (message: string) => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function stdev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export type UnitPhase = "escalation" | "watch" | "routine";

export function computeUnitStats(
  patients: PatientLive[],
  nurses: NurseFixture[],
  proposals: Proposal[],
): {
  census: number;
  rn: number;
  pending: number;
  stress: number;
  phase: UnitPhase;
} {
  const census = patients.length;
  const rn = nurses.length;
  const pending = proposals.filter((p) => p.status === "pending" && p.tier >= 2).length;
  const escalatedCount = patients.filter((p) => p.status === "escalated").length;
  const avgEws =
    patients.length === 0 ? 0 : patients.reduce((sum, p) => sum + p.ews, 0) / patients.length;

  const nurseLoads = nurses.map((n) =>
    patients.filter((p) => p.nurseId === n.id).reduce((sum, p) => sum + p.acuity, 0),
  );
  const loadStdev = stdev(nurseLoads);

  const stress = clamp(
    Math.round(8 * avgEws + 12 * escalatedCount + 6 * pending + 4 * loadStdev),
    0,
    100,
  );

  const hasPendingRrt = proposals.some(
    (p) => p.status === "pending" && p.kind === "escalate-rapid-response",
  );
  const hasWatch = patients.some((p) => p.status === "watch");

  let phase: UnitPhase = "routine";
  if (escalatedCount > 0 || hasPendingRrt) phase = "escalation";
  else if (hasWatch) phase = "watch";

  return { census, rn, pending, stress, phase };
}

/** Agents "present" — decision or proposal — within this many sim-minutes of the clock. */
const PRESENCE_WINDOW_MINUTES = 30;

function minutesApart(a: string, b: string): number {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return Infinity;
  return Math.abs(ta - tb) / 60_000;
}

function isAgentActive(
  agent: AgentId,
  decisions: DecisionRecord[],
  proposals: Proposal[],
  simTime: string,
): boolean {
  if (
    decisions.some(
      (d) => d.agent === agent && minutesApart(d.simTime, simTime) <= PRESENCE_WINDOW_MINUTES,
    )
  ) {
    return true;
  }
  return proposals.some(
    (p) =>
      p.agent === agent && minutesApart(p.createdSimTime, simTime) <= PRESENCE_WINDOW_MINUTES,
  );
}

export function CommandBar({
  unitName,
  runId,
  source,
  scenario,
  patients,
  nurses,
  proposals,
  decisions,
  hasSbar,
  onOpenHuddle,
  onOpenSbar,
  onOpenAgent,
  onCommandError,
}: CommandBarProps) {
  const stats = computeUnitStats(patients, nurses, proposals);

  const phaseLabel =
    stats.phase === "escalation"
      ? "ESCALATION ACTIVE"
      : stats.phase === "watch"
        ? "WATCH"
        : "ROUTINE OPS";

  const phaseClass =
    stats.phase === "escalation"
      ? "stat-phase-escalation"
      : stats.phase === "watch"
        ? "stat-phase-watch"
        : "stat-phase-routine";

  const stressBarClass =
    stats.stress >= 70
      ? "stat-stress-bar-escalated"
      : stats.stress >= 40
        ? "stat-stress-bar-watch"
        : "";

  return (
    <header className="command-bar print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="brand-lockup min-w-0">
          <RelayMark className="brand-mark" size={20} />
          <span className="wordmark">Relay</span>
          <span className="unit-name truncate text-sm">{unitName}</span>
        </div>

        <div className="stats-strip" aria-label="Unit live stats">
          <div className="stat-tile">
            <span className="stat-tile-label">Census</span>
            <span className="stat-tile-value tabular-nums">{stats.census}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-tile-label">RN</span>
            <span className="stat-tile-value tabular-nums">{stats.rn}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-tile-label">Pending</span>
            <span className="stat-tile-value tabular-nums">{stats.pending}</span>
          </div>
          <div className="stat-tile" title={`STRESS ${stats.stress} — early-warning burden, escalations, waiting decisions, and load spread combined`}>
            <span className="stat-tile-label">Stress</span>
            <span className="stat-tile-value tabular-nums">{stats.stress}</span>
            <span className={`stat-stress-bar ${stressBarClass}`} aria-hidden="true">
              <span style={{ width: `${stats.stress}%` }} />
            </span>
          </div>
          <div className="stat-tile stat-tile-phase">
            <span className="stat-tile-label">Phase</span>
            <span className={`stat-tile-value ${phaseClass}`}>{phaseLabel}</span>
          </div>
        </div>

        <nav className="agent-dots" aria-label="Agent presence">
          {Object.values(AGENTS).map((meta) => {
            const Icon = meta.Icon;
            const active = isAgentActive(meta.id, decisions, proposals, scenario.simTime);
            return (
              <button
                key={meta.id}
                type="button"
                className="agent-dot-btn"
                title={meta.label}
                aria-label={`Open ${meta.label} activity`}
                onClick={() => onOpenAgent(meta.id)}
              >
                <span
                  className="agent-glyph"
                  style={{ color: meta.accent, background: meta.accentSoft }}
                >
                  <Icon size={12} />
                </span>
                <span
                  className={`agent-presence-dot${active ? " agent-presence-active" : ""}`}
                  style={active ? { background: meta.accent, color: meta.accent } : undefined}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <time
            className="sim-clock tabular-nums"
            dateTime={scenario.simTime}
            title={scenario.simTime}
          >
            {formatSimClock(scenario.simTime)}
          </time>
          <span className={`source-badge source-${source}`}>{source}</span>
          <button type="button" className="btn btn-ghost" onClick={onOpenHuddle}>
            <Users size={14} />
            Shift huddle
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onOpenSbar}
            disabled={!hasSbar && source === "preview"}
            title="Open SBAR handoff"
          >
            <FileText size={14} />
            SBAR
          </button>
          <OperatorDrawer
            scenario={scenario}
            runId={runId}
            source={source}
            onCommandError={onCommandError}
          />
        </div>
      </div>
    </header>
  );
}
