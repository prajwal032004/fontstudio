import { cn } from "@/lib/utils";

/** Font Studio mark: an "a" built from a Bézier contour with visible handles. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="var(--primary)" />
      <path
        d="M20.5 22.5V13.6c0-2.7-2-4.1-4.6-4.1-2.1 0-3.7.9-4.4 2.5M20.5 16.6c-1.2-.5-2.6-.7-4-.7-3 0-5.1 1.3-5.1 3.6 0 2 1.6 3.2 3.9 3.2 2.5 0 4.2-1.4 5.2-3.2"
        fill="none"
        stroke="var(--on-primary)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M11.5 12 8.3 10.2" stroke="#fde68a" strokeWidth="1" />
      <circle cx="8.3" cy="10.2" r="1.3" fill="#fde68a" />
      <rect x="10.4" y="10.9" width="2.2" height="2.2" fill="var(--primary)" stroke="var(--on-primary)" strokeWidth="0.9" />
    </svg>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <span className="display-hand text-[22px] text-fg">
          font<span className="text-accent">studio</span>
        </span>
      )}
    </span>
  );
}
