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

export function patientLabel(
  patients: { id: string; bed: string; name: string }[],
  patientId: string,
): string {
  const p = patients.find((x) => x.id === patientId);
  return p ? `${p.bed} ${p.name}` : patientId;
}
