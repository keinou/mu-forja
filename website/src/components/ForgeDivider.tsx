export function ForgeDivider() {
  return (
    <div className="forge-divider" aria-hidden="true">
      <span className="forge-divider-line" />
      <svg className="forge-divider-sigil" width="38" height="14" viewBox="0 0 38 14" fill="none">
        <path d="M1 7H12L19 1.5L26 7H37" stroke="rgba(212,155,66,0.55)" strokeWidth="1" />
        <path d="M12 7L19 12.5L26 7" stroke="rgba(212,155,66,0.45)" strokeWidth="1" />
        <rect x="17" y="5" width="4" height="4" transform="rotate(45 19 7)" fill="#f2cb7c" />
      </svg>
      <span className="forge-divider-line" />
    </div>
  );
}
