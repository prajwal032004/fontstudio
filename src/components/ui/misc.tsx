"use client";

import { Component, use, type ErrorInfo, type ReactNode } from "react";
import { browser } from "react-dom";
import { AlertOctagon, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, Spinner } from "./button";

/** Suspends during prerendering so children render only in the browser. */
export function BrowserOnly({ children, reason }: { children: ReactNode; reason?: string }) {
  use(browser(reason ?? "Font Studio stores projects in IndexedDB and renders with browser-only APIs."));
  return <>{children}</>;
}

export function LoadingScreen({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-bg">
      <div className="flex items-center gap-3 text-[13px] text-subtle">
        <Spinner className="size-4 text-accent" />
        {label}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon && <div className="mb-4 flex size-11 items-center justify-center rounded-md border border-line bg-raised text-subtle [&_svg]:size-5">{icon}</div>}
      <h3 className="text-sm font-medium text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-subtle">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

interface EBState {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode; label?: string; compact?: boolean }, EBState> {
  state: EBState = { error: null };
  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Font Studio error boundary", error, info.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={cn("flex w-full flex-col items-center justify-center gap-3 p-8 text-center", this.props.compact ? "h-full" : "min-h-[60vh]")}>
        <AlertOctagon className="size-6 text-danger" />
        <div>
          <p className="text-sm font-medium text-fg">{this.props.label ?? "This panel crashed"}</p>
          <p className="mt-1 max-w-md font-mono text-2xs text-subtle">{this.state.error.message}</p>
        </div>
        <p className="max-w-md text-xs text-subtle">Your project is saved locally after every change, so no work has been lost.</p>
        <Button size="sm" icon={<RotateCcw className="size-3.5" />} onClick={() => this.setState({ error: null })}>
          Try again
        </Button>
      </div>
    );
  }
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex h-8 items-center justify-between", className)}>
      <h3 className="text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">{children}</h3>
      {action}
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-md border border-line bg-panel", className)}>{children}</section>;
}
