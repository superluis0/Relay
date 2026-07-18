import type { AgentId, DecisionRecord, Proposal } from "@relay/shared";

import { AGENTS, agentMeta } from "../lib/agents";

interface AgentMeshProps {
  decisions: DecisionRecord[];
  proposals: Proposal[];
  /** Current scenario clock — presence pulses when an agent has recent activity relative to it. */
  simTime: string;
  onOpenAgent: (agent: AgentId) => void;
}

/** Agents "present" — decision or proposal — within this many sim-minutes of the clock pulse. */
const PRESENCE_WINDOW_MINUTES = 30;

function minutesApart(a: string, b: string): number {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return Infinity;
  return Math.abs(ta - tb) / 60_000;
}

/** Most recent decision for an agent (highest seq), or null if it hasn't acted yet. */
function latestDecisionFor(decisions: DecisionRecord[], agent: AgentId): DecisionRecord | null {
  let latest: DecisionRecord | null = null;
  for (const d of decisions) {
    if (d.agent !== agent) continue;
    if (!latest || d.seq > latest.seq) latest = d;
  }
  return latest;
}

function isAgentActive(
  agent: AgentId,
  decisions: DecisionRecord[],
  proposals: Proposal[],
  simTime: string,
): boolean {
  const hasRecentDecision = decisions.some(
    (d) => d.agent === agent && minutesApart(d.simTime, simTime) <= PRESENCE_WINDOW_MINUTES,
  );
  if (hasRecentDecision) return true;
  return proposals.some(
    (p) => p.agent === agent && minutesApart(p.createdSimTime, simTime) <= PRESENCE_WINDOW_MINUTES,
  );
}

/**
 * Slim always-visible strip of the six NIGHTINGALE agents — one tile each,
 * with a presence dot and the agent's latest decision summary. Clicking a
 * tile opens the AgentDetail dialog for that agent.
 */
export function AgentMesh({ decisions, proposals, simTime, onOpenAgent }: AgentMeshProps) {
  return (
    <nav className="agent-mesh print:hidden" aria-label="Agent mesh">
      {Object.values(AGENTS).map((meta) => {
        const Icon = meta.Icon;
        const latest = latestDecisionFor(decisions, meta.id);
        const active = isAgentActive(meta.id, decisions, proposals, simTime);
        return (
          <button
            key={meta.id}
            type="button"
            className="agent-tile"
            aria-label={`Open ${meta.label} activity`}
            onClick={() => onOpenAgent(meta.id)}
          >
            <span className="agent-tile-head">
              <span
                className="agent-glyph"
                style={{ color: meta.accent, background: meta.accentSoft }}
              >
                <Icon size={13} />
              </span>
              <span className="agent-tile-name">{meta.label}</span>
              <span
                className={`agent-presence-dot${active ? " agent-presence-active" : ""}`}
                style={active ? { background: meta.accent, color: meta.accent } : undefined}
                aria-hidden="true"
              />
            </span>
            <span className="agent-tile-summary">{latest ? latest.summary : "—"}</span>
          </button>
        );
      })}
    </nav>
  );
}
