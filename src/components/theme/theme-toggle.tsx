"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, readThemePreference, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";

function subscribe(cb: () => void) {
  window.addEventListener("font-studio:theme", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("font-studio:theme", cb);
    window.removeEventListener("storage", cb);
  };
}

/** Current theme preference; "system" during server render. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, readThemePreference, () => "system");
}

/** Keeps "system" in sync with the OS while the page is open. */
function useSystemThemeSync(pref: ThemePreference) {
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);
}

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "system", label: "System", Icon: Monitor },
  { value: "dark", label: "Dark", Icon: Moon },
];

/** Compact icon button that cycles light → dark → system. */
export function ThemeToggle({ className, tipSide }: { className?: string; tipSide?: "bottom" | "right" | "top" }) {
  const pref = useThemePreference();
  useSystemThemeSync(pref);
  const next: ThemePreference = pref === "light" ? "dark" : pref === "dark" ? "system" : "light";
  const current = OPTIONS.find((o) => o.value === pref)!;
  const label = `Theme: ${current.label} (switch to ${next})`;
  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      aria-label={label}
      data-tip={`Theme · ${current.label}`}
      data-tip-side={tipSide === "bottom" ? undefined : tipSide}
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-hover hover:text-fg",
        className,
      )}
    >
      {OPTIONS.map(({ value, Icon }) => (
        <Icon
          key={value}
          aria-hidden
          className={cn(
            "absolute size-4 transition-all duration-300",
            value === pref ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0",
          )}
        />
      ))}
    </button>
  );
}

/** Segmented Light / System / Dark control for menus and settings. */
export function ThemeSegmented({ className }: { className?: string }) {
  const pref = useThemePreference();
  useSystemThemeSync(pref);
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex rounded-md border border-line bg-hover p-0.5", className)}>
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={pref === value}
          onClick={() => applyTheme(value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs transition-colors",
            pref === value ? "bg-panel text-fg shadow-card" : "text-muted hover:text-fg",
          )}
        >
          <Icon className="size-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}
