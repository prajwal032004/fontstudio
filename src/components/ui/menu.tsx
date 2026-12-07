"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
  separator?: boolean;
}

/** Lightweight dropdown menu with keyboard navigation. Rendered outside its card so cards and scroll areas never clip it. */
export function Menu({
  trigger,
  items,
  align = "end",
  className,
}: {
  trigger: (props: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu" }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const list = useRef<HTMLDivElement>(null);

  // place next to the trigger, flipping upwards when there is no room below
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el || !root) return;
    const r = root.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    const vw = document.documentElement.clientWidth;
    const below = r.bottom + 4;
    const top = below + h > window.innerHeight - 8 ? r.top - h - 4 : below;
    const left = align === "end" ? r.right - w : r.left;
    el.style.top = `${Math.max(8, Math.min(top, window.innerHeight - h - 8))}px`;
    el.style.left = `${Math.max(8, Math.min(left, vw - w - 8))}px`;
  }, [open, align, root]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDoc = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root?.contains(t) && !list.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        close();
        root?.querySelector("button")?.focus({ preventScroll: true });
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const btns = [...(list.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [])];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        const n = e.key === "ArrowDown" ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
        btns[n]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, root]);

  return (
    <div ref={setRoot} className={cn("relative inline-flex", className)}>
      {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": "menu" })}
      {open && root && createPortal(
        <div
          ref={list}
          role="menu"
          className="fixed left-0 top-0 z-50 min-w-48 animate-pop-in rounded-md border border-line-strong bg-raised p-1 shadow-pop"
        >
          {items.map((it, i) =>
            it.separator ? (
              <div key={i} className="my-1 h-px bg-line" />
            ) : (
              <button
                key={i}
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.onSelect?.();
                }}
                className={cn(
                  "flex h-8 w-full items-center gap-2.5 rounded-sm px-2 text-left text-[13px] outline-none transition-colors disabled:opacity-40 [&_svg]:size-3.5",
                  it.danger ? "text-danger hover:bg-danger-soft focus:bg-danger-soft" : "text-fg hover:bg-hover focus:bg-hover",
                )}
              >
                <span className="flex w-4 justify-center text-subtle">{it.icon}</span>
                <span className="flex-1">{it.label}</span>
                {it.shortcut && <span className="font-mono text-2xs text-subtle">{it.shortcut}</span>}
              </button>
            ),
          )}
        </div>,
        // the landing page has its own colours, so stay inside it
        root.closest(".landing") ?? document.body,
      )}
    </div>
  );
}
