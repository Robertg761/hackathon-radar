// Line icons on a 16px grid, drawn in the current text colour.
import type { ReactNode } from "react";

function Icon({
  children,
  className = "h-4 w-4",
  fill = "none",
}: {
  children: ReactNode;
  className?: string;
  fill?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      fill={fill}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

type P = { className?: string; filled?: boolean };

export const CalendarIcon = ({ className }: P) => (
  <Icon className={className}>
    <rect x="2" y="3" width="12" height="11" rx="1.5" />
    <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
  </Icon>
);

export const HeartIcon = ({ className, filled }: P) => (
  <Icon className={className} fill={filled ? "currentColor" : "none"}>
    <path d="M8 13.5S2 10 2 5.9A3 3 0 0 1 8 4.6 3 3 0 0 1 14 5.9C14 10 8 13.5 8 13.5Z" />
  </Icon>
);

export const CheckIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="m3 8.5 3.2 3.2L13 4.8" />
  </Icon>
);

export const XIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);

export const UndoIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6" />
    <path d="M5.5 4 3 6.5 5.5 9" />
  </Icon>
);

export const SearchIcon = ({ className }: P) => (
  <Icon className={className}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3.5 3.5" />
  </Icon>
);

export const ChevronIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="m4 6 4 4 4-4" />
  </Icon>
);

export const SlidersIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M2 4.5h7M12.5 4.5H14M2 11.5h1.5M7 11.5h7" />
    <circle cx="10.75" cy="4.5" r="1.75" />
    <circle cx="5.25" cy="11.5" r="1.75" />
  </Icon>
);

export const ArrowOutIcon = ({ className }: P) => (
  <Icon className={className}>
    <path d="M5 11 11 5M6 5h5v5" />
  </Icon>
);

export const BellIcon = ({ className, filled }: P) => (
  <Icon className={className}>
    <path
      d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11Z"
      fill={filled ? "currentColor" : "none"}
    />
    <path d="M6.75 14.25h2.5" />
  </Icon>
);
