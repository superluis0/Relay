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
  accent: string;
  accentSoft: string;
  Icon: LucideIcon;
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  surveillance: {
    id: "surveillance",
    label: "Surveillance",
    accent: "var(--agent-surveillance)",
    accentSoft: "color-mix(in oklab, var(--agent-surveillance) 18%, transparent)",
    Icon: Activity,
  },
  workflow: {
    id: "workflow",
    label: "Workflow",
    accent: "var(--agent-workflow)",
    accentSoft: "color-mix(in oklab, var(--agent-workflow) 18%, transparent)",
    Icon: ListChecks,
  },
  coordination: {
    id: "coordination",
    label: "Coordination",
    accent: "var(--agent-coordination)",
    accentSoft: "color-mix(in oklab, var(--agent-coordination) 18%, transparent)",
    Icon: Share2,
  },
  staffing: {
    id: "staffing",
    label: "Staffing",
    accent: "var(--agent-staffing)",
    accentSoft: "color-mix(in oklab, var(--agent-staffing) 18%, transparent)",
    Icon: Users,
  },
  discharge: {
    id: "discharge",
    label: "Discharge",
    accent: "var(--agent-discharge)",
    accentSoft: "color-mix(in oklab, var(--agent-discharge) 18%, transparent)",
    Icon: LogOut,
  },
  orchestrator: {
    id: "orchestrator",
    label: "Orchestrator",
    accent: "var(--agent-orchestrator)",
    accentSoft: "color-mix(in oklab, var(--agent-orchestrator) 18%, transparent)",
    Icon: GitMerge,
  },
};

export function agentMeta(id: AgentId): AgentMeta {
  return AGENTS[id];
}
