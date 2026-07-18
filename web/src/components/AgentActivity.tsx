import { useState } from "react";
import type { DecisionRecord } from "@relay/shared";
import { ChevronDown, ChevronRight } from "lucide-react";

import { agentMeta } from "../lib/agents";
import { formatSimShort } from "../lib/format";

interface AgentActivityProps {
  decisions: DecisionRecord[];
}

export function AgentActivity({ decisions }: AgentActivityProps) {
  const sorted = [...decisions].sort((a, b) => b.seq - a.seq);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="panel-section">
      <h2 className="section-title">Agent activity</h2>
      <ul className="space-y-1">
        {sorted.map((d) => {
          const meta = agentMeta(d.agent);
          const Icon = meta.Icon;
          const open = openId === d.id;
          return (
            <li key={d.id} className="decision-row">
              <button
                type="button"
                className="decision-head"
                onClick={() => setOpenId(open ? null : d.id)}
              >
                <span
                  className="agent-glyph"
                  style={{ color: meta.accent, background: meta.accentSoft }}
                >
                  <Icon size={13} />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="mr-2 text-[11px] font-medium" style={{ color: meta.accent }}>
                    {meta.label}
                  </span>
                  <span className="text-sm text-zinc-200">{d.summary}</span>
                </span>
                <span className="tabular-nums text-[11px] text-zinc-500">
                  {formatSimShort(d.simTime)}
                </span>
                {open ? (
                  <ChevronDown size={14} className="text-zinc-500" />
                ) : (
                  <ChevronRight size={14} className="text-zinc-500" />
                )}
              </button>
              {open && (
                <div className="decision-body">
                  <p className="text-[11px] text-zinc-400">
                    <span className="text-zinc-500">Rule · </span>
                    <code className="text-zinc-300">{d.rule}</code>
                  </p>
                  <ul className="mt-1.5 space-y-0.5">
                    {d.evidence.map((e, i) => (
                      <li key={i} className="text-[11px] text-zinc-400">
                        <span className="chip chip-evidence mr-1">{e.kind}</span>
                        {e.ref}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
