"use client";

import { create } from "zustand";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "info" | "success" | "warning" | "error";
interface Toast {
  id: number;
  tone: Tone;
  title: string;
  description?: string;
}

const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let nextId = 1;

export function toast(title: string, opts: { tone?: Tone; description?: string; duration?: number } = {}) {
  const id = nextId++;
  useToasts.setState((s) => ({ items: [...s.items.slice(-3), { id, tone: opts.tone ?? "info", title, description: opts.description }] }));
  setTimeout(() => dismiss(id), opts.duration ?? (opts.tone === "error" ? 7000 : 3500));
  return id;
}
toast.success = (title: string, description?: string) => toast(title, { tone: "success", description });
toast.error = (title: string, description?: string) => toast(title, { tone: "error", description });
toast.warning = (title: string, description?: string) => toast(title, { tone: "warning", description });

function dismiss(id: number) {
  useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}

const icons = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: XCircle };
const tones = { info: "text-accent", success: "text-success", warning: "text-warning", error: "text-danger" };

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 max-sm:bottom-20">
      {items.map((t) => {
        const Icon = icons[t.tone];
        return (
          <div key={t.id} role="status" className="pointer-events-auto flex animate-pop-in items-start gap-3 rounded-md border border-line-strong bg-raised px-3.5 py-3 shadow-pop">
            <Icon className={cn("mt-0.5 size-4 shrink-0", tones[t.tone])} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-fg">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-muted">{t.description}</p>}
            </div>
            <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-subtle hover:text-fg">
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
