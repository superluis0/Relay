import type { ChapterId, ScenarioStatus, UnitStateSnapshot } from "@relay/shared";

import { NightingaleEngine } from "./engine/engine";
import { loadScenario, scenarioBookmarks, ScenarioInjector } from "./scenario/injector";

export class NightingaleRuntime {
  private runNumber = 0;
  private engineValue!: NightingaleEngine;
  private injectorValue!: ScenarioInjector;

  constructor() {
    this.reset();
  }

  private boot(): void {
    const { fixture, commitments } = loadScenario();
    const bookmarks = scenarioBookmarks();
    const scenario: ScenarioStatus = {
      scriptId: "relay-phase-b",
      playing: false,
      simTime: bookmarks[0].simTime,
      speed: 15,
      bookmarks,
      currentBookmark: "baseline",
    };
    this.engineValue = new NightingaleEngine(
      `run-${this.runNumber}`,
      fixture.unitName,
      fixture.patients,
      fixture.nurses,
      commitments.map((commitment) => ({ ...commitment, status: "active" })),
      scenario,
    );
    this.injectorValue = new ScenarioInjector(this.engineValue, fixture);
    this.injectorValue.initialize();
  }

  get engine(): NightingaleEngine {
    return this.engineValue;
  }

  state(): UnitStateSnapshot {
    const state = this.engineValue.state();
    const now = Date.parse(state.scenario.simTime);
    const current = [...state.scenario.bookmarks]
      .reverse()
      .find((bookmark) => Date.parse(bookmark.simTime) <= now);
    state.scenario.currentBookmark = current?.label ?? "baseline";
    return state;
  }

  play(speed?: number): UnitStateSnapshot {
    this.injectorValue.play(speed ?? 15);
    return this.state();
  }

  pause(): UnitStateSnapshot {
    this.injectorValue.pause();
    return this.state();
  }

  step(minutes?: number): UnitStateSnapshot {
    this.injectorValue.pause();
    this.injectorValue.advance(minutes ?? 15);
    return this.state();
  }

  seek(bookmark: ChapterId): UnitStateSnapshot {
    this.injectorValue.seek(bookmark);
    return this.state();
  }

  reset(): UnitStateSnapshot {
    if (this.injectorValue) this.injectorValue.pause();
    this.runNumber += 1;
    this.boot();
    return this.state();
  }
}

export function createRuntime(): NightingaleRuntime {
  return new NightingaleRuntime();
}
