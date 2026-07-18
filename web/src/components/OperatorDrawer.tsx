import { useEffect, useRef, useState } from "react";
import type { ChapterId, ScenarioStatus } from "@relay/shared";
import { Pause, Play, RotateCcw, SkipForward, SlidersHorizontal, UserPlus } from "lucide-react";

import type { DataSource } from "../state/commands";
import { commands } from "../state/commands";

interface OperatorDrawerProps {
  scenario: ScenarioStatus;
  runId: string;
  source: DataSource;
  onCommandError?: (message: string) => void;
}

function commandErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

/**
 * Operator controls, off the main surface: replay transport, run identity,
 * and live intake. The console itself stays a product, not a simulator.
 */
export function OperatorDrawer({ scenario, runId, source, onCommandError }: OperatorDrawerProps) {
  const [open, setOpen] = useState(false);
  const [admitting, setAdmitting] = useState(false);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"female" | "male">("female");
  const [reason, setReason] = useState("");
  const [acuity, setAcuity] = useState("2");
  const rootRef = useRef<HTMLDivElement>(null);

  const currentIndex = scenario.bookmarks.findIndex(
    (b) => b.label === scenario.currentBookmark,
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const runCommand = (action: () => Promise<unknown>, fallback: string) => {
    void action().catch((err: unknown) => {
      onCommandError?.(commandErrorMessage(err, fallback));
    });
  };

  const submitAdmission = () => {
    const parsedAge = Number(age);
    if (!name.trim() || !reason.trim() || !Number.isFinite(parsedAge) || parsedAge <= 0) {
      onCommandError?.("Admission needs a name, age, and admit reason.");
      return;
    }
    setAdmitting(true);
    void commands
      .admitPatient(source, {
        name: name.trim(),
        age: Math.round(parsedAge),
        sex,
        admitReason: reason.trim(),
        acuity: Number(acuity),
      })
      .then(() => {
        setName("");
        setAge("");
        setReason("");
        setAcuity("2");
      })
      .catch((err: unknown) => {
        onCommandError?.(commandErrorMessage(err, "Admission failed"));
      })
      .finally(() => setAdmitting(false));
  };

  return (
    <div className="operator-root" ref={rootRef}>
      <button
        type="button"
        className={`btn btn-icon${open ? " btn-icon-active" : ""}`}
        title="Operator controls"
        aria-label="Operator controls"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <SlidersHorizontal size={14} />
      </button>

      {open && (
        <div className="operator-drawer" role="dialog" aria-label="Operator controls">
          <p className="rail-subtitle mb-1.5">Replay</p>
          <div className="flex flex-wrap items-center gap-1.5">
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
            <select
              className="bookmark-select"
              aria-label="Seek to moment"
              value={scenario.currentBookmark}
              onChange={(e) =>
                runCommand(
                  () => commands.seek(source, e.target.value as ChapterId),
                  "Seek failed",
                )
              }
            >
              {scenario.bookmarks.map((b, index) => {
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
            <button
              type="button"
              className="btn btn-icon"
              title="Reset"
              onClick={() => runCommand(() => commands.reset(source), "Reset failed")}
            >
              <RotateCcw size={14} />
            </button>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-zinc-600" title={runId}>
            {runId}
          </p>

          <p className="rail-subtitle mb-1.5 mt-3">Admit patient</p>
          <div className="operator-form">
            <input
              className="operator-input"
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Patient name"
            />
            <div className="flex gap-1.5">
              <input
                className="operator-input w-16"
                placeholder="Age"
                inputMode="numeric"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                aria-label="Age"
              />
              <select
                className="bookmark-select flex-1"
                value={sex}
                onChange={(e) => setSex(e.target.value as "female" | "male")}
                aria-label="Sex"
              >
                <option value="female">female</option>
                <option value="male">male</option>
              </select>
              <select
                className="bookmark-select w-24"
                value={acuity}
                onChange={(e) => setAcuity(e.target.value)}
                aria-label="Acuity"
              >
                {["1", "2", "3", "4", "5"].map((a) => (
                  <option key={a} value={a}>
                    acuity {a}
                  </option>
                ))}
              </select>
            </div>
            <input
              className="operator-input"
              placeholder="Admit reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-label="Admit reason"
            />
            <button
              type="button"
              className="btn btn-primary justify-center"
              disabled={admitting || source === "preview"}
              title={source === "preview" ? "Connect to the runtime to admit" : undefined}
              onClick={submitAdmission}
            >
              <UserPlus size={13} />
              {admitting ? "Admitting…" : "Admit"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
