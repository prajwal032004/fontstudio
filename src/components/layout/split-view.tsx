"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Work area + side panel. Side by side on desktop; below `lg` there isn't room
 * for both, so a tab switch shows one at a time at full height.
 */
export function SplitView({ main, side, mainLabel, sideLabel }: { main: ReactNode; side: ReactNode; mainLabel: string; sideLabel: string }) {
  const [view, setView] = useState<"main" | "side">("main");
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-line bg-raised p-1.5 lg:hidden">
        {(["main", "side"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={cn("h-10 rounded-md text-[13px] font-medium transition-colors", view === v ? "bg-panel text-fg shadow-card" : "text-subtle")}
          >
            {v === "main" ? mainLabel : sideLabel}
          </button>
        ))}
      </div>
      <div className={cn("min-h-0 min-w-0 flex-1 flex-col", view === "main" ? "flex" : "hidden lg:flex")}>{main}</div>
      <div className={cn("min-h-0 flex-1 lg:block lg:flex-none", view === "side" ? "block" : "hidden")}>{side}</div>
    </div>
  );
}
