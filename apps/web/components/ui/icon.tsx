const paths = {
  app: "M2.75 4.5c0-.7.55-1.25 1.25-1.25h8c.7 0 1.25.55 1.25 1.25v7c0 .7-.55 1.25-1.25 1.25H4c-.7 0-1.25-.55-1.25-1.25v-7ZM2.75 6.5h10.5",
  arrowDown: "M8 3.5v9M4.5 9 8 12.5 11.5 9",
  arrowUp: "M8 12.5v-9M4.5 7 8 3.5 11.5 7",
  arrowOut: "m5.25 10.75 5.5-5.5M6.25 5.25h4.5v4.5",
  alert: "M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5.25V8.5M8 10.7v.05",
  bell: "M4.5 7a3.5 3.5 0 0 1 7 0v2.4l1.25 1.85h-9.5L4.5 9.4V7ZM6.6 13.4c.3.4.8.6 1.4.6s1.1-.2 1.4-.6",
  bang: "M8 3.75v5M8 12v.05",
  check: "m3.5 8.5 3 3 6-7",
  chevronDown: "m4.5 6.25 3.5 3.5 3.5-3.5",
  chevronRight: "m6.25 4.5 3.5 3.5-3.5 3.5",
  chevrons: "m5.25 6 2.75-2.75L10.75 6M5.25 10 8 12.75 10.75 10",
  clock: "M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5.25V8l1.9 1.25",
  // One line that leaves for two places, and two that arrive as one.
  destinations: "M2.25 8h2.5c3 0 2.75-4 5.75-4h2.75M4.75 8c3 0 2.75 4 5.75 4h2.75M11.5 2.25 13.25 4 11.5 5.75M11.5 10.25 13.25 12l-1.75 1.75",
  sources: "M2.25 4h2.5c3 0 2.75 4 5.75 4h2.75M2.25 12h2.5c3 0 2.75-4 5.75-4M11.5 6.25 13.25 8 11.5 9.75",
  close: "m4.25 4.25 7.5 7.5m0-7.5-7.5 7.5",
  copy: "M6 5.75c0-.7.55-1.25 1.25-1.25h5c.7 0 1.25.55 1.25 1.25v6.5c0 .7-.55 1.25-1.25 1.25h-5C6.55 13.5 6 12.95 6 12.25v-6.5ZM10 2.5H3.75c-.7 0-1.25.55-1.25 1.25V11",
  eye: "M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8ZM8 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z",
  eyeOff:
    "M6.6 3.9c.45-.1.9-.15 1.4-.15C12 3.75 14.25 8 14.25 8s-.6 1.15-1.75 2.25M10.5 11.65c-.75.37-1.58.6-2.5.6C4 12.25 1.75 8 1.75 8s.95-1.8 2.75-3.05M2.5 2.5l11 11",
  flag: "M3.75 13.5v-11M3.75 3.25h7.9c.4 0 .63.45.4.78L10.5 6.25l1.55 2.22c.23.33 0 .78-.4.78h-7.9",
  flask: "M6 2.5h4M6.75 2.5v3.9L3.5 11.9a1.05 1.05 0 0 0 .9 1.6h7.2a1.05 1.05 0 0 0 .9-1.6L9.25 6.4V2.5M4.9 9.75h6.2",
  grip: "M6 4h.01M6 8h.01M6 12h.01M10 4h.01M10 8h.01M10 12h.01",
  overview: "M1.75 8.5H4.5L6.5 3.25 9.5 12.75l2-4.25h2.75",
  list: "M2.75 4.25h10.5M2.75 8h10.5M2.75 11.75h6",
  minus: "M4 8h8",
  moon: "M13.25 9.6A5.5 5.5 0 0 1 6.4 2.75a5.5 5.5 0 1 0 6.85 6.85Z",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  pause: "M5.75 4v8M10.25 4v8",
  plus: "M8 3.5v9M3.5 8h9",
  retry: "M13 8a5 5 0 1 1-1.5-3.55M13 2.5V5h-2.5",
  send: "M13.25 2.75 2.75 6.9l4.4 1.95 1.95 4.4 4.15-10.5ZM7.15 8.85l2.5-2.5",
  settings:
    "M6.76 3.52 6.97 1.99h2.06l.21 1.53 1.05.43 1.23-.93 1.46 1.46-.93 1.23.43 1.05 1.53.21v2.06l-1.53.21-.43 1.05.93 1.23-1.46 1.46-1.23-.93-1.05.43-.21 1.53H6.97l-.21-1.53-1.05-.43-1.23.93-1.46-1.46.93-1.23-.43-1.05-1.53-.21V6.97l1.53-.21.43-1.05-.93-1.23 1.46-1.46 1.23.93 1.05-.43ZM8 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z",
  sidebar: "M2.25 4.5c0-.7.55-1.25 1.25-1.25h9c.7 0 1.25.55 1.25 1.25v7c0 .7-.55 1.25-1.25 1.25h-9c-.7 0-1.25-.55-1.25-1.25v-7ZM6.25 3.25v9.5",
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
      strokeWidth={name === "more" || name === "grip" ? 2 : 1.5}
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
