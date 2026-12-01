export function BrandLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-strong bg-inset text-accent-text">
        <svg
          viewBox="0 0 24 24"
          className="h-4.5 w-4.5"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold tracking-tight text-ink">
              AXLY Chaperone
            </span>
          </div>
          <p className="text-xs font-medium text-ink-secondary">
            Security Gateway
          </p>
        </div>
      )}
    </div>
  );
}
