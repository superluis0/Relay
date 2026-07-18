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
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
    >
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
