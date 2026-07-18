interface Series {
  values: number[];
  stroke: string;
  opacity?: number;
  strokeWidth?: number;
}

interface SparklineProps {
  series: Series[];
  width?: number;
  height?: number;
  className?: string;
}

function pathFor(values: number[], width: number, height: number, pad = 2): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const innerH = height - pad * 2;
  const innerW = width - pad * 2;
  return values
    .map((v, i) => {
      const x = pad + (values.length === 1 ? innerW / 2 : (i / (values.length - 1)) * innerW);
      const y = pad + innerH - ((v - min) / span) * innerH;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function Sparkline({
  series,
  width = 96,
  height = 28,
  className = "",
}: SparklineProps) {
  const pad = 2;
  const midY = height / 2;
  const topY = pad + 1;
  const botY = height - pad - 1;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
    >
      {/* Subtle grid ticks — blueprint technical linework */}
      <line
        x1={pad}
        y1={topY}
        x2={width - pad}
        y2={topY}
        stroke="var(--spark-grid)"
        strokeWidth={0.75}
      />
      <line
        x1={pad}
        y1={midY}
        x2={width - pad}
        y2={midY}
        stroke="var(--spark-grid)"
        strokeWidth={0.75}
      />
      <line
        x1={pad}
        y1={botY}
        x2={width - pad}
        y2={botY}
        stroke="var(--spark-grid)"
        strokeWidth={0.75}
      />
      {series.map((s, i) => (
        <path
          key={i}
          d={pathFor(s.values, width, height)}
          fill="none"
          stroke={s.stroke}
          strokeOpacity={s.opacity ?? 1}
          strokeWidth={s.strokeWidth ?? 1.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
