"use client";

import {
  forwardRef,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

const fieldBase =
  "w-full rounded-sm border border-line bg-field text-fg placeholder:text-subtle outline-none transition-colors hover:border-line-strong focus:border-accent-line focus:bg-field focus:ring-2 focus:ring-accent-line/50 disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(fieldBase, "h-8 px-2.5 text-[13px]", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={cn(fieldBase, "px-2.5 py-2 text-[13px] leading-relaxed", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <div className={cn("relative", className)}>
      <select
        ref={ref}
        className={cn(fieldBase, "h-8 appearance-none pl-2.5 pr-7 text-[13px]")}
        {...rest}
      >
        {children}
      </select>
      <svg className="pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 text-subtle" viewBox="0 0 12 12" aria-hidden>
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </div>
  );
});

export function Field({
  label,
  hint,
  children,
  className,
  htmlFor,
  inline,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
  inline?: boolean;
}) {
  return (
    <div className={cn(inline ? "flex items-center justify-between gap-3" : "flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-2xs font-medium uppercase tracking-[0.06em] text-subtle">
        {label}
      </label>
      {children}
      {hint && <p className="text-2xs text-subtle">{hint}</p>}
    </div>
  );
}

/**
 * Numeric input that commits on Enter/blur, supports arrow-key stepping
 * (Shift = ×10) and horizontal drag-scrubbing on its label.
 */
export function NumberField({
  value,
  onChange,
  label,
  step = 1,
  min,
  max,
  suffix,
  precision = 0,
  className,
  disabled,
  title,
}: {
  value: number | null;
  onChange: (v: number) => void;
  label?: string;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  precision?: number;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const id = useId();
  const fmt = (v: number | null) => (v == null || !isFinite(v) ? "" : String(Number(v.toFixed(precision))));
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  const scrub = useRef<{ x: number; v: number } | null>(null);
  const shown = focused ? text : fmt(value);

  const clampV = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (raw: string) => {
    // allow simple arithmetic such as "500+20"
    let v = Number(raw);
    if (!isFinite(v) && /^[\d\s+\-*/.()]+$/.test(raw)) {
      try {
        v = Function(`"use strict";return (${raw})`)() as number;
      } catch {
        v = NaN;
      }
    }
    if (isFinite(v)) onChange(clampV(Number(v.toFixed(precision))));
    setText(fmt(value));
  };

  return (
    <div className={cn("flex h-7 items-center rounded-sm border border-line bg-field transition-colors focus-within:border-accent-line hover:border-line-strong", disabled && "opacity-50", className)} title={title}>
      {label && (
        <label
          htmlFor={id}
          className="flex h-full cursor-ew-resize select-none items-center pl-2 pr-1 text-2xs font-medium text-subtle"
          onPointerDown={(e) => {
            if (disabled || value == null) return;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            scrub.current = { x: e.clientX, v: value };
          }}
          onPointerMove={(e) => {
            if (!scrub.current) return;
            const dx = e.clientX - scrub.current.x;
            const mult = e.shiftKey ? 10 : 1;
            onChange(clampV(Number((scrub.current.v + Math.round(dx / 2) * step * mult).toFixed(precision))));
          }}
          onPointerUp={() => (scrub.current = null)}
        >
          {label}
        </label>
      )}
      <input
        id={id}
        inputMode="decimal"
        disabled={disabled}
        value={shown}
        onFocus={(e) => {
          setText(fmt(value));
          setFocused(true);
          requestAnimationFrame(() => e.target.select());
        }}
        onBlur={(e) => {
          setFocused(false);
          commit(e.target.value);
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setText(fmt(value));
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const base = Number(text);
            const cur = isFinite(base) ? base : value ?? 0;
            const next = clampV(Number((cur + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1)).toFixed(precision)));
            setText(fmt(next));
            onChange(next);
          }
        }}
        className="h-full w-full min-w-0 bg-transparent px-1.5 text-right font-mono text-xs tabular-nums text-fg outline-none"
      />
      {suffix && <span className="pr-2 text-2xs text-subtle">{suffix}</span>}
    </div>
  );
}

export function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  format,
  className,
  "aria-label": ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label?: ReactNode;
  format?: (v: number) => string;
  className?: string;
  "aria-label"?: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {label && (
        <div className="flex items-center justify-between text-2xs text-subtle">
          <span className="font-medium uppercase tracking-[0.06em]">{label}</span>
          <span className="font-mono tabular-nums text-muted">{format ? format(value) : value}</span>
        </div>
      )}
      <input
        type="range"
        className="fs-range w-full"
        aria-label={ariaLabel ?? (typeof label === "string" ? label : undefined)}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--fill" as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-3", className)}>
      {(label || description) && (
        <span className="flex flex-col">
          {label && <span className="text-[13px] text-fg">{label}</span>}
          {description && <span className="text-2xs text-subtle">{description}</span>}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-[18px] w-8 shrink-0 rounded-full border transition-colors",
          checked ? "border-primary bg-primary" : "border-line-strong bg-field",
        )}
      >
        <span
          className={cn(
            "absolute left-0 top-[2px] size-3 rounded-full shadow-sm transition-transform",
            checked ? "translate-x-[15px] bg-on-primary" : "translate-x-[2px] bg-muted",
          )}
        />
      </button>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-sm border border-line bg-field p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-1 rounded-xs px-2 transition-colors [&_svg]:size-3.5",
            size === "sm" ? "h-6 text-2xs" : "h-7 text-xs",
            value === o.value ? "bg-active text-fg shadow-sm" : "text-subtle hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ColorField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    // keep local text in sync with external changes (render-phase update pattern)
    setPrev(value);
    setText(value);
  }
  return (
    <div className="flex h-7 items-center gap-1.5 rounded-sm border border-line bg-field pl-1 pr-2">
      <input
        type="color"
        aria-label={label ?? "Colour"}
        value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="size-5 cursor-pointer rounded-xs border-0 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-[3px] [&::-webkit-color-swatch]:border-0"
      />
      <input
        value={text}
        aria-label={`${label ?? "Colour"} hex value`}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (/^#[0-9a-f]{6}$/i.test(text) ? onChange(text) : setText(value))}
        className="w-16 bg-transparent font-mono text-2xs uppercase text-muted outline-none"
      />
    </div>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-line-strong bg-raised px-1 font-mono text-[10px] text-muted", className)}>
      {children}
    </kbd>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "success" | "warning" | "danger"; className?: string }) {
  const tones = {
    neutral: "bg-hover text-muted",
    accent: "bg-accent-soft text-accent-strong",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  };
  return <span className={cn("inline-flex h-5 items-center gap-1 rounded-xs px-1.5 text-2xs font-medium", tones[tone], className)}>{children}</span>;
}

export function Progress({ value, className, tone = "accent" }: { value: number; className?: string; tone?: "accent" | "success" | "warning" | "danger" }) {
  const c = { accent: "bg-accent", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone];
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-line-strong", className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width] duration-300", c)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}
