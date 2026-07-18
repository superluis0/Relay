import { useEffect, useRef } from "react";
import type { AuditEntry } from "@relay/shared";

import { formatSimShort } from "../lib/format";

interface AuditLogProps {
  audit: AuditEntry[];
}

export function AuditLog({ audit }: AuditLogProps) {
  const sorted = [...audit].sort((a, b) => b.seq - a.seq);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    topRef.current?.scrollIntoView({ block: "start" });
  }, [sorted[0]?.id]);

  return (
    <section className="panel-section flex min-h-0 flex-1 flex-col">
      <h2 className="section-title">Audit log</h2>
      <div className="audit-scroll">
        <div ref={topRef} />
        <ul className="space-y-0.5 font-mono text-[11px] leading-relaxed">
          {sorted.map((e) => (
            <li key={e.id} className="audit-row">
              <span className="tabular-nums text-zinc-600">{String(e.seq).padStart(3, "0")}</span>
              <span className="tabular-nums text-zinc-500">{formatSimShort(e.simTime)}</span>
              <span className="text-cyan-600/90">{e.actor}</span>
              <span className="text-zinc-300">{e.action}</span>
              {e.writeBack && (
                <span className="text-zinc-600">· {e.writeBack}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
