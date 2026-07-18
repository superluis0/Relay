import type { AgentId } from "@relay/shared";
import {
  Activity,
  GitMerge,
  ListChecks,
  LogOut,
  Share2,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface AgentMeta {
  id: AgentId;
  label: string;
  /** One-line description of the agent's remit, shown in the Agent Mesh detail dialog. */
  charter: string;
  accent: string;
  accentSoft: string;
  Icon: LucideIcon;
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  surveillance: {
    id: "surveillance",
    label: "Surveillance",
    charter: "Watches vital-sign trends ahead of alarm thresholds.",
    accent: "var(--agent-surveillance)",
    accentSoft: "color-mix(in oklab, var(--agent-surveillance) 18%, transparent)",
    Icon: Activity,
  },
  workflow: {
    id: "workflow",
    label: "Workflow",
    charter: "Tracks the promises made in conversation — schedules, triggers, overdue care.",
    accent: "var(--agent-workflow)",
    accentSoft: "color-mix(in oklab, var(--agent-workflow) 18%, transparent)",
    Icon: ListChecks,
  },
  coordination: {
    id: "coordination",
    label: "Coordination",
    charter: "Routes work across pharmacy, providers, dietary, case management, and transport.",
    accent: "var(--agent-coordination)",
    accentSoft: "color-mix(in oklab, var(--agent-coordination) 18%, transparent)",
    Icon: Share2,
  },
  staffing: {
    id: "staffing",
    label: "Staffing",
    charter: "Balances patient acuity against nursing capacity under hard safety constraints.",
    accent: "var(--agent-staffing)",
    accentSoft: "color-mix(in oklab, var(--agent-staffing) 18%, transparent)",
    Icon: Users,
  },
  discharge: {
    id: "discharge",
    label: "Discharge",
    charter: "Tracks barriers standing between each patient and a safe discharge.",
    accent: "var(--agent-discharge)",
    accentSoft: "color-mix(in oklab, var(--agent-discharge) 18%, transparent)",
    Icon: LogOut,
  },
  orchestrator: {
    id: "orchestrator",
    label: "Orchestrator",
    charter: "Arbitrates between agents and assembles the unit's single prioritized plan.",
    accent: "var(--agent-orchestrator)",
    accentSoft: "color-mix(in oklab, var(--agent-orchestrator) 18%, transparent)",
    Icon: GitMerge,
  },
};

export function agentMeta(id: AgentId): AgentMeta {
  return AGENTS[id];
}
