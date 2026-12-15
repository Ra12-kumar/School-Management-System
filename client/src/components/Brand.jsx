// Product mark: a ruled register page.
export function Brand({ onDark = false }) {
  return (
    <span className={`flex items-center gap-2.5 font-semibold ${onDark ? 'text-surface' : 'text-navy'}`}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="2" width="18" height="20" rx="1" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M8 2v20M11.5 8h6M11.5 12h6M11.5 16h4" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      School Management
    </span>
  );
}
