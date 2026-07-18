/** Format ISO sim time for large clock display (local tabular). */
export function formatSimClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

export function formatSimDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatSimShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

export function nurseName(
  nurses: { id: string; name: string }[],
  nurseId: string,
): string {
  return nurses.find((n) => n.id === nurseId)?.name ?? nurseId;
}

/** Sim-relative age like "just now", "12m", "1h 05m" between two ISO times. */
export function formatSimAge(fromIso: string, nowIso: string): string {
  const from = new Date(fromIso).getTime();
  const now = new Date(nowIso).getTime();
  if (Number.isNaN(from) || Number.isNaN(now)) return "";
  const minutes = Math.max(0, Math.round((now - from) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function patientLabel(
  patients: { id: string; bed: string; name: string }[],
  patientId: string,
): string {
  const p = patients.find((x) => x.id === patientId);
  return p ? `${p.bed} ${p.name}` : patientId;
}
