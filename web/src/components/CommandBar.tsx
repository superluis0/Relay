import type { ChapterId, ScenarioStatus } from "@relay/shared";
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

export function CommandBar({
  unitName,
  runId,
  source,
  scenario,
  hasSbar,
  onOpenHuddle,
  onOpenSbar,
  onCommandError,
}: CommandBarProps) {
  const currentIndex = scenario.bookmarks.findIndex(
    (b) => b.label === scenario.currentBookmark,
  );

  const runCommand = (action: () => Promise<unknown>, fallback: string) => {
    void action().catch((err: unknown) => {
      onCommandError?.(commandErrorMessage(err, fallback));
    });
  };

  return (
    <header className="command-bar print:hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="brand-lockup min-w-0">
          <RelayMark className="brand-mark" size={20} />
          <span className="wordmark">Relay</span>
          <span className="unit-name truncate text-sm">{unitName}</span>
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
