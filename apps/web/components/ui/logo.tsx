// The mark is one line that arrives, then branches to two apps.
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 text-base font-medium tracking-tight">
      <svg aria-hidden="true" className="size-7" fill="none" viewBox="0 0 32 32">
        <rect className="fill-primary" height="32" rx="8" width="32" />
        <path
          className="stroke-primary-foreground"
          d="M9 16h6m0-6v12m0-12h7M15 22h7"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <circle className="fill-primary-foreground" cx="9" cy="16" r="2.75" />
      </svg>
      Relaymark
    </span>
  );
}
