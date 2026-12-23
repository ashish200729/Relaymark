const paths = {
  arrowOut: "m5.25 10.75 5.5-5.5M6.25 5.25h4.5v4.5",
  alert: "M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5.25V8.5M8 10.7v.05",
  bang: "M8 3.75v5M8 12v.05",
  check: "m3.5 8.5 3 3 6-7",
  chevronDown: "m4.5 6.25 3.5 3.5 3.5-3.5",
  chevronRight: "m6.25 4.5 3.5 3.5-3.5 3.5",
  clock: "M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5.25V8l1.9 1.25",
  close: "m4.25 4.25 7.5 7.5m0-7.5-7.5 7.5",
  copy: "M6 5.75c0-.7.55-1.25 1.25-1.25h5c.7 0 1.25.55 1.25 1.25v6.5c0 .7-.55 1.25-1.25 1.25h-5C6.55 13.5 6 12.95 6 12.25v-6.5ZM10 2.5H3.75c-.7 0-1.25.55-1.25 1.25V11",
  eye: "M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8ZM8 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z",
  eyeOff:
    "M6.6 3.9c.45-.1.9-.15 1.4-.15C12 3.75 14.25 8 14.25 8s-.6 1.15-1.75 2.25M10.5 11.65c-.75.37-1.58.6-2.5.6C4 12.25 1.75 8 1.75 8s.95-1.8 2.75-3.05M2.5 2.5l11 11",
  minus: "M4 8h8",
  moon: "M13.25 9.6A5.5 5.5 0 0 1 6.4 2.75a5.5 5.5 0 1 0 6.85 6.85Z",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  pause: "M5.75 4v8M10.25 4v8",
  plus: "M8 3.5v9M3.5 8h9",
  retry: "M13 8a5 5 0 1 1-1.5-3.55M13 2.5V5h-2.5",
  signOut: "M6.25 13.25H4c-.7 0-1.25-.55-1.25-1.25V4c0-.7.55-1.25 1.25-1.25h2.25M10.25 10.75 13 8l-2.75-2.75M13 8H6.25",
  search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.25 10.25l3.25 3.25",
  sun: "M8 10.75a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5ZM8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9",
  trash: "M3 4.5h10M6.25 4.5V3.25c0-.4.35-.75.75-.75h2c.4 0 .75.35.75.75V4.5M4.25 4.5l.5 8c.05.55.5 1 1.05 1h4.4c.55 0 1-.45 1.05-1l.5-8",
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      data-icon={name}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={name === "more" ? 2 : 1.5}
      viewBox="0 0 16 16"
      width={size}
    >
      <path d={paths[name]} />
    </svg>
  );
}

// A tick that draws itself when `drawn` turns true.
export function DrawnCheck({ drawn, size = 16 }: { drawn: boolean; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="drawn-check"
      data-drawn={drawn}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      viewBox="0 0 16 16"
      width={size}
    >
      <path d={paths.check} pathLength={1} />
    </svg>
  );
}

// Our loading mark: something travelling from one place to another.
export function RelayDot({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <path d="M2.5 8h11" opacity="0.3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      <circle className="relay-dot" cx="2.5" cy="8" fill="currentColor" r="2" />
    </svg>
  );
}
