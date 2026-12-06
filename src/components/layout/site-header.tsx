"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, FileUp, Keyboard, Menu as MenuIcon, Plus, Settings, Sparkles, X } from "lucide-react";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "@/components/ui/button";
import { GithubIcon } from "@/components/landing/primitives";
import { ThemeSegmented, ThemeToggle } from "@/components/theme/theme-toggle";
import { Logo } from "./logo";

const LINKS = [
  { id: "projects", label: "Projects" },
  { id: "tester", label: "Font tester" },
  { id: "features", label: "Features" },
  { id: "how", label: "How it works" },
  { id: "open-source", label: "Open source" },
];

/** Warm announcement strip shown under the navigation bar. */
export function AnnouncementBar() {
  return (
    <div className="border-b border-honey bg-butter bg-sunlit">
      <a
        href={SITE.github}
        target="_blank"
        rel="noreferrer"
        className="group mx-auto flex h-10 max-w-6xl items-center justify-center gap-2 px-4 text-[13px] font-medium text-accent"
      >
        <Sparkles className="size-3.5 shrink-0" />
        <span className="truncate">
          100% free &amp; open source — no login, nothing uploaded.
          <span className="hidden sm:inline"> Star the project on GitHub</span>
        </span>
        <ArrowRight className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </a>
    </div>
  );
}

/** Sticky 64px site navigation with section highlighting, theme toggle and mobile sheet. */
export function SiteHeader({
  onNew,
  onImport,
  onShortcuts,
  importing,
}: {
  onNew: () => void;
  onImport: () => void;
  onShortcuts: () => void;
  importing?: boolean;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<{ left: number; width: number } | null>(null);
  const [activeRect, setActiveRect] = useState<{ left: number; width: number } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const pill = hover ?? activeRect;

  // keep the resting highlight under the active section's link
  useEffect(() => {
    const el = active ? navRef.current?.querySelector<HTMLElement>(`[data-nav="${active}"]`) : null;
    const update = () => setActiveRect(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [active]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-40% 0px -50% 0px", threshold: [0, 0.25, 0.5] },
    );
    LINKS.forEach((l) => {
      const el = document.getElementById(l.id);
      if (el) io.observe(el);
    });
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-40">
        <div
          className={cn(
            "mx-auto transition-all duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            scrolled ? "max-w-[1180px] px-3 pt-3 sm:px-4" : "max-w-full px-0 pt-0",
          )}
        >
        <div
          className={cn(
            "mx-auto flex h-16 items-center gap-3 border transition-all duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            scrolled
              ? "h-14 max-w-[1180px] rounded-full border-line bg-panel/75 px-3 shadow-float backdrop-blur-xl backdrop-saturate-150 sm:px-4"
              : "max-w-6xl rounded-none border-transparent bg-transparent px-4 sm:px-6",
          )}
        >
          <Link href="/" aria-label={`${SITE.name} home`} className="shrink-0 transition-transform hover:scale-[1.03]">
            <Logo />
          </Link>

          <nav
            ref={navRef}
            aria-label="Primary"
            onMouseLeave={() => setHover(null)}
            className="relative ml-4 hidden items-center rounded-full p-1 md:flex lg:ml-6"
          >
            {/* gliding highlight that follows the hovered (or active) link */}
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1 bottom-1 rounded-full bg-hover transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
                pill ? "opacity-100" : "opacity-0",
              )}
              style={pill ? { left: pill.left, width: pill.width } : undefined}
            />
            {LINKS.map((l) => (
              <a
                key={l.id}
                href={`#${l.id}`}
                data-nav={l.id}
                onMouseEnter={(e) => setHover({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth })}
                onFocus={(e) => setHover({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth })}
                onBlur={() => setHover(null)}
                className={cn(
                  "relative z-10 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  active === l.id ? "text-fg" : "text-muted hover:text-fg",
                )}
              >
                {l.label}
                <span
                  aria-hidden
                  className={cn(
                    "absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent transition-all duration-300",
                    active === l.id ? "scale-100 opacity-100" : "scale-0 opacity-0",
                  )}
                />
              </a>
            ))}
            <Link
              href="/svg-editor"
              onMouseEnter={(e) => setHover({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth })}
              onFocus={(e) => setHover({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth })}
              onBlur={() => setHover(null)}
              className="relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:text-fg"
            >
              SVG editor
              <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent-strong">New</span>
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="group hidden h-8 items-center gap-2 rounded-sm px-2.5 text-sm font-medium text-muted transition-colors hover:bg-hover hover:text-fg sm:inline-flex"
            >
              <GithubIcon className="size-4" />
              <span className="hidden xl:inline">GitHub</span>
              <ArrowUpRight className="hidden size-3 opacity-50 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 xl:block" />
            </a>
            <ThemeToggle />
            <IconButton label="Keyboard shortcuts" className="hidden lg:inline-flex" onClick={onShortcuts}>
              <Keyboard />
            </IconButton>
            <Link
              href="/settings"
              aria-label="Settings"
              data-tip="Settings"
              className="hidden size-8 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg lg:inline-flex [&_svg]:size-4"
            >
              <Settings />
            </Link>
            <span className="mx-1.5 hidden h-5 w-px bg-line lg:block" />
            <Button variant="secondary" size="md" className="hidden sm:inline-flex" icon={<FileUp className="size-3.5" />} loading={importing} onClick={onImport}>
              Import
            </Button>
            <Button variant="primary" size="md" icon={<Plus className="size-3.5" />} onClick={onNew}>
              <span className="hidden sm:inline">New font</span>
            </Button>
            <IconButton label="Open menu" className="md:hidden" onClick={() => setOpen(true)}>
              <MenuIcon />
            </IconButton>
          </div>
        </div>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 animate-fade-in bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-3 top-3 animate-pop-in rounded-2xl border border-line bg-panel p-4 shadow-float">
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <IconButton label="Close menu" onClick={() => setOpen(false)}>
                <X />
              </IconButton>
            </div>
            <nav className="flex flex-col">
              {LINKS.map((l) => (
                <a key={l.id} href={`#${l.id}`} onClick={() => setOpen(false)} className="rounded-md px-3 py-3 text-[15px] font-medium text-fg hover:bg-hover">
                  {l.label}
                </a>
              ))}
              <Link href="/svg-editor" className="rounded-md px-3 py-3 text-[15px] font-medium text-fg hover:bg-hover">
                SVG editor
              </Link>
              <Link href="/settings" className="rounded-md px-3 py-3 text-[15px] font-medium text-fg hover:bg-hover">
                Settings
              </Link>
            </nav>
            <div className="mt-3 flex items-center justify-between rounded-md border border-line px-3 py-2">
              <span className="text-sm text-muted">Theme</span>
              <ThemeSegmented />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" icon={<FileUp className="size-4" />} onClick={() => { setOpen(false); onImport(); }}>
                Import
              </Button>
              <a href={SITE.github} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line-strong text-sm font-medium text-fg hover:bg-hover">
                <GithubIcon /> GitHub
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
