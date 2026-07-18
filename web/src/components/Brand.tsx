interface RelayMarkProps {
  className?: string;
  size?: number;
  title?: string;
}

/**
 * Geometric handoff mark: two offset horizontal strokes joined by a
 * diagonal baton — a signal being passed. Single currentColor stroke.
 */
export function RelayMark({ className = "", size = 20, title }: RelayMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {/* Upper-left horizontal stroke */}
      <path
        d="M3 8h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Diagonal baton bridging upper-left to lower-right */}
      <path
        d="M11 8l2 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Lower-right horizontal stroke */}
      <path
        d="M13 16h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
