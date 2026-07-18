import type {
  ChapterId,
  NurseFixture,
  PatientLive,
  Proposal,
  ScenarioStatus,
} from "@relay/shared";
import {
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Users,
  FileText,
} from "lucide-react";

import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";
import { formatSimClock } from "../lib/format";
import { RelayMark } from "./Brand";

interface CommandBarProps {
  unitName: string;
  runId: string;
  source: DataSource;
  scenario: ScenarioStatus;
  patients: PatientLive[];
  nurses: NurseFixture[];
  proposals: Proposal[];
  hasSbar: boolean;
  onOpenHuddle: () => void;
  onOpenSbar: () => void;
  onCommandError?: (message: string) => void;
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function stdev(values: number[]): number {
  if (values.length === 0) return 0;
  if (values.length === 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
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
  const pending = proposals.filter(
    (p) => p.status === "pending" && p.tier >= 2,
  ).length;
  const escalatedCount = patients.filter((p) => p.status === "escalated").length;
  const avgEws =
    patients.length === 0
      ? 0
      : patients.reduce((sum, p) => sum + p.ews, 0) / patients.length;

  const nurseLoads = nurses.map((n) =>
    patients
      .filter((p) => p.nurseId === n.id)
      .reduce((sum, p) => sum + p.acuity, 0),
  );
  // If no nurses, treat load stdev as 0
  const loadStdev = stdev(nurseLoads);

  const stress = clamp(
    Math.round(8 * avgEws + 12 * escalatedCount + 6 * pending + 4 * loadStdev),
    0,
    100,
  );

  const hasPendingRrt = proposals.some(
    (p) =>
      p.status === "pending" && p.kind === "escalate-rapid-response",
  );
  const hasWatch = patients.some((p) => p.status === "watch");

  let phase: UnitPhase = "routine";
  if (escalatedCount > 0 || hasPendingRrt) phase = "escalation";
  else if (hasWatch) phase = "watch";

  return { census, rn, pending, stress, phase };
}

export function CommandBar({
  unitName,
  runId,
  source,
  scenario,
  patients,
  nurses,
  proposals,
  hasSbar,
  onOpenHuddle,
  onOpenSbar,
  onCommandError,
}: CommandBarProps) {
  const currentIndex = scenario.bookmarks.findIndex(
    (b) => b.label === scenario.currentBookmark,
  );

  const stats = computeUnitStats(patients, nurses, proposals);

  const runCommand = (action: () => Promise<unknown>, fallback: string) => {
    void action().catch((err: unknown) => {
      onCommandError?.(commandErrorMessage(err, fallback));
    });
  };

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
          <div className="stat-tile" title={`STRESS ${stats.stress}`}>
            <span className="stat-tile-label">STRESS</span>
            <span className="stat-tile-value tabular-nums">{stats.stress}</span>
            <span
              className={`stat-stress-bar ${stressBarClass}`}
              aria-hidden="true"
            >
              <span style={{ width: `${stats.stress}%` }} />
            </span>
          </div>
          <div className="stat-tile stat-tile-phase">
            <span className="stat-tile-label">Phase</span>
            <span className={`stat-tile-value ${phaseClass}`}>{phaseLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <time
            className="sim-clock tabular-nums"
            dateTime={scenario.simTime}
            title={scenario.simTime}
          >
            {formatSimClock(scenario.simTime)}
          </time>
          <span className={`source-badge source-${source}`}>{source}</span>
          <span className="truncate text-[11px] font-mono text-zinc-600" title={runId}>
            {runId}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          <span className="mr-1 text-[10px] uppercase tracking-wider text-zinc-600">
            Scenario Replay
          </span>
          <button
            type="button"
            className="btn btn-icon"
            title={scenario.playing ? "Pause" : "Play"}
            onClick={() =>
              runCommand(
                () => (scenario.playing ? commands.pause(source) : commands.play(source)),
                scenario.playing ? "Pause failed" : "Play failed",
              )
            }
          >
            {scenario.playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            type="button"
            className="btn btn-icon"
            title="Step"
            onClick={() => runCommand(() => commands.step(source), "Step failed")}
          >
            <SkipForward size={14} />
          </button>
          <label className="flex items-center gap-1 text-[11px] text-zinc-400">
            <span className="sr-only">Bookmark</span>
            <select
              className="bookmark-select"
              value={scenario.currentBookmark}
              onChange={(e) =>
                runCommand(
                  () => commands.seek(source, e.target.value as ChapterId),
                  "Seek failed",
                )
              }
            >
              {scenario.bookmarks.map((b, index) => {
                // Only disable strictly earlier bookmarks; current remains selectable.
                const isPast = currentIndex >= 0 && index < currentIndex;
                return (
                  <option
                    key={b.label}
                    value={b.label}
                    disabled={isPast}
                    title={isPast ? "Reset to revisit earlier moments" : undefined}
                  >
                    {b.label}
                  </option>
                );
              })}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-icon"
            title="Reset"
            onClick={() => runCommand(() => commands.reset(source), "Reset failed")}
          >
            <RotateCcw size={14} />
          </button>
          <button type="button" className="btn btn-ghost" onClick={onOpenHuddle}>
            <Users size={14} />
            Shift huddle
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onOpenSbar}
            disabled={!hasSbar}
            title={hasSbar ? "Open SBAR handoff draft" : "No handoff drafted yet"}
            aria-disabled={!hasSbar}
          >
            <FileText size={14} />
            SBAR
          </button>
        </div>
      </div>

      <p className="banner-line">
        Glass Brain — agent observability layer. The product is the plan, the sheet, and the
        handoff.
      </p>
    </header>
  );
}
