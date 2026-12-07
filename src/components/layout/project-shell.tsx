"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, Signature, CloudOff, Loader2, Menu as MenuIcon, Redo2, Undo2, X, Check, Keyboard } from "lucide-react";
import { useProject } from "@/stores/project-store";
import { isUntouched } from "@/lib/storage/drafts";
import { buildPreviewFont, resetPreviewFont } from "@/stores/preview-font-store";
import { cn, isTypingTarget, modKey } from "@/lib/utils";
import { IconButton } from "@/components/ui/button";
import { EmptyState, ErrorBoundary, LoadingScreen } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ShortcutsDialog } from "@/components/dialogs/shortcuts-dialog";
import { LogoMark } from "./logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { PROJECT_NAV, SETTINGS_NAV, type Section } from "./nav";

/** Loads the project named in ?project= and renders the workspace shell around `children`. */
export function ProjectRoute({ section, children, actions, title }: { section: Section; children: ReactNode; actions?: ReactNode; title?: string }) {
  const params = useSearchParams();
  const id = params.get("project");
  const status = useProject((s) => s.status);
  const projectId = useProject((s) => s.project?.id);
  const load = useProject((s) => s.load);
  const recovered = useProject((s) => s.recovered);
  const router = useRouter();

  useEffect(() => {
    if (id) void load(id);
  }, [id, load]);

  useEffect(() => {
    if (recovered) toast.warning("Project recovered", "The last save was incomplete, so the most recent backup snapshot was restored.");
  }, [recovered]);

  if (!id) {
    return (
      <EmptyState
        className="h-dvh"
        title="No project selected"
        description="Open a project from the dashboard to start editing."
        action={<Button variant="primary" onClick={() => router.push("/")}>Go to dashboard</Button>}
      />
    );
  }
  if (status === "not-found") {
    return (
      <EmptyState
        className="h-dvh"
        icon={<CloudOff />}
        title="Project not found"
        description="This project isn't saved in this browser. Projects only exist on the device where they were created; import an exported project file to open it here."
        action={<Button variant="primary" onClick={() => router.push("/")}>Back to dashboard</Button>}
      />
    );
  }
  if (status === "error") {
    return <EmptyState className="h-dvh" icon={<AlertTriangle />} title="Could not open project" description={useProject.getState().error ?? undefined} />;
  }
  if (status !== "ready" || projectId !== id) return <LoadingScreen label="Opening project" />;
  return (
    <ProjectShell section={section} actions={actions} title={title}>
      {children}
    </ProjectShell>
  );
}

function SaveIndicator() {
  const saveState = useProject((s) => s.saveState);
  const err = useProject((s) => s.saveError);
  const save = useProject((s) => s.save);
  const untouched = useProject((s) => !!s.project && isUntouched(s.project));
  const map = {
    saved: untouched
      ? { icon: <span className="size-1.5 rounded-full bg-faint" />, text: "Not saved yet", cls: "text-subtle" }
      : { icon: <Check className="size-3" />, text: "Saved", cls: "text-subtle" },
    dirty: { icon: <span className="size-1.5 rounded-full bg-warning" />, text: "Unsaved", cls: "text-muted" },
    saving: { icon: <Loader2 className="size-3 animate-spin" />, text: "Saving", cls: "text-muted" },
    error: { icon: <AlertTriangle className="size-3" />, text: "Save failed", cls: "text-danger" },
  }[saveState];
  return (
    <button
      onClick={() => void save()}
      title={err ?? (untouched ? "Saves by itself as soon as you add or change something." : `Saved in this browser. ${modKey()}+S to save now.`)}
      className={cn("hidden h-6 items-center gap-1.5 rounded-xs px-1.5 text-2xs transition-colors hover:bg-hover sm:inline-flex", map.cls)}
    >
      {map.icon}
      {map.text}
    </button>
  );
}

function ProjectName() {
  const name = useProject((s) => s.project?.info.familyName ?? "");
  const style = useProject((s) => s.project?.info.styleName ?? "");
  const mutate = useProject((s) => s.mutate);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (editing) {
    return (
      <input
        ref={input}
        defaultValue={name}
        aria-label="Font family name"
        className="h-7 w-48 rounded-xs border border-accent-line bg-field px-2 text-[13px] font-medium text-fg outline-none"
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v && v !== name) mutate((p) => ({ ...p, info: { ...p.info, familyName: v } }), "Rename font");
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  }
  return (
    <button onDoubleClick={() => setEditing(true)} onClick={() => setEditing(true)} title="Rename" className="flex min-w-0 items-baseline gap-1.5 rounded-xs px-1.5 py-0.5 hover:bg-hover">
      <span className="truncate text-[13px] font-medium text-fg">{name}</span>
      <span className="hidden truncate text-xs text-subtle sm:inline">{style}</span>
    </button>
  );
}

/** Rebuilds the in-browser preview font whenever outlines, metrics or kerning change. */
function PreviewFontBuilder() {
  const project = useProject((s) => s.project);
  const txn = useProject((s) => s.txn);
  useEffect(() => {
    if (!project) return;
    const t = setTimeout(() => void buildPreviewFont(project), txn ? 450 : 200);
    return () => clearTimeout(t);
  }, [project?.glyphs, project?.metrics, project?.kerning, project?.info, txn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => resetPreviewFont(), []);
  return null;
}

/** Global project shortcuts: save, undo, redo, shortcuts help. */
function GlobalShortcuts({ onHelp }: { onHelp: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "s") {
        e.preventDefault();
        void useProject.getState().save().then(() => {
          const { project, saveState } = useProject.getState();
          if (project && isUntouched(project)) toast("Nothing to save yet", { description: "It saves by itself once you add or change something." });
          else if (saveState === "saved") toast.success("Project saved", "Stored locally in this browser.");
        });
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (mod && k === "z" && !e.shiftKey) {
        e.preventDefault();
        useProject.getState().undo();
      } else if (mod && ((k === "z" && e.shiftKey) || k === "y")) {
        e.preventDefault();
        useProject.getState().redo();
      } else if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        onHelp();
      }
    };
    const onHide = () => {
      if (useProject.getState().saveState !== "saved") void useProject.getState().save();
    };
    // Always confirm refresh / tab close inside a project: in-progress work such as
    // handwriting detection and letter assignments lives only in memory.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useProject.getState().saveState !== "saved") void useProject.getState().save();
      e.preventDefault();
      e.returnValue = ""; // required by some browsers to show the "Leave site?" prompt
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [onHelp]);
  return null;
}

const MOBILE_TABS: Section[] = ["handwriting", "glyphs", "preview", "export"];

export function ProjectShell({ section, children, actions, title }: { section: Section; children: ReactNode; actions?: ReactNode; title?: string }) {
  const projectId = useProject((s) => s.project!.id);
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const undoLabel = useProject((s) => s.past[s.past.length - 1]?.label);
  const redoLabel = useProject((s) => s.future[s.future.length - 1]?.label);
  const undo = useProject((s) => s.undo);
  const redo = useProject((s) => s.redo);
  const [navOpen, setNavOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const letterCount = useProject((s) => Object.values(s.project!.glyphs).reduce((n, g) => n + (g.contours.length && g.unicode !== null && g.unicode > 0x20 ? 1 : 0), 0));
  const current = PROJECT_NAV.find((n) => n.id === section)!;
  const q = `?project=${encodeURIComponent(projectId)}`;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg">
      <PreviewFontBuilder />
      <GlobalShortcuts onHelp={() => setHelpOpen(true)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Navigation rail — handwriting first; every later step works on the letters it creates */}
      <nav aria-label="Project sections" className="hidden w-[76px] shrink-0 flex-col items-center border-r border-line bg-raised py-3 md:flex">
        <Link href="/" aria-label="Home" className="mb-4 rounded-md p-0.5 transition-transform hover:scale-105" data-tip="Home" data-tip-side="right">
          <LogoMark className="size-8" />
        </Link>
        <div className="flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-2">
          {PROJECT_NAV.map((n, i) => {
            const Icon = n.icon;
            const active = n.id === section;
            const featured = n.group === "create";
            const newGroup = i > 0 && PROJECT_NAV[i - 1].group !== n.group;
            return (
              <div key={n.id} className="flex w-full flex-col items-center">
                {newGroup && <span className="my-1.5 h-px w-8 bg-line" />}
                <Link
                  href={`${n.href}${q}`}
                  aria-label={n.label}
                  aria-current={active ? "page" : undefined}
                  data-tip={n.description}
                  data-tip-side="right"
                  className={cn(
                    "group relative flex w-full flex-col items-center gap-1 rounded-lg py-1.5 transition-colors",
                    active ? "text-fg" : "text-subtle hover:text-fg",
                  )}
                >
                  <span
                    className={cn(
                      "flex items-center justify-center rounded-lg border transition-all [&_svg]:size-[18px]",
                      featured ? "size-11" : "size-9",
                      active
                        ? "border-transparent bg-primary text-on-primary shadow-card"
                        : featured
                          ? "border-honey bg-butter text-accent group-hover:shadow-card"
                          : "border-transparent group-hover:bg-hover",
                    )}
                  >
                    <Icon strokeWidth={1.8} />
                  </span>
                  <span className={cn("text-[10px] leading-none", active || featured ? "font-semibold" : "font-medium")}>{n.short}</span>
                  {featured && !active && <span className="absolute right-2.5 top-1.5 size-2 rounded-full bg-accent ring-2 ring-raised" aria-hidden />}
                </Link>
              </div>
            );
          })}
        </div>
        <div className="flex flex-col items-center gap-0.5 pt-2">
          <ThemeToggle tipSide="right" />
          <IconButton label="Keyboard shortcuts" tipSide="right" onClick={() => setHelpOpen(true)}>
            <Keyboard strokeWidth={1.75} />
          </IconButton>
          <Link href={SETTINGS_NAV.href} aria-label="Settings" data-tip="Settings" data-tip-side="right" className="flex size-8 items-center justify-center rounded-sm text-subtle hover:bg-hover hover:text-fg [&_svg]:size-4">
            <SETTINGS_NAV.icon strokeWidth={1.75} />
          </Link>
        </div>
      </nav>

      {/* Mobile navigation sheet */}
      {navOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/25 dark:bg-black/60" onClick={() => setNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 animate-pop-in flex-col gap-0.5 border-r border-line bg-panel p-3 shadow-float">
            <div className="mb-4 flex items-center justify-between">
              <Link href="/" className="flex items-center gap-2 text-sm font-semibold"><LogoMark /> Font Studio</Link>
              <IconButton label="Close navigation" onClick={() => setNavOpen(false)}><X /></IconButton>
            </div>
            {PROJECT_NAV.map((n) => {
              const Icon = n.icon;
              return (
                <Link
                  key={n.id}
                  href={`${n.href}${q}`}
                  onClick={() => setNavOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm",
                    n.id === section ? "bg-primary text-on-primary" : n.group === "create" ? "bg-butter font-medium text-accent" : "text-muted hover:bg-hover",
                  )}
                >
                  <Icon className="size-4" />
                  <span className="flex-1">{n.label}</span>
                  {n.group === "create" && n.id !== section && <span className="text-2xs">Start here</span>}
                </Link>
              );
            })}
            <Link href="/settings" className="mt-auto flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm text-muted hover:bg-hover">
              <SETTINGS_NAV.icon className="size-4" /> Settings
            </Link>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-bg px-3">
          <Link href="/" aria-label="Home" className="mr-1 flex size-10 shrink-0 items-center justify-center md:hidden">
            <LogoMark className="size-8" />
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            <ProjectName />
            <span className="hidden text-faint lg:inline">/</span>
            <span className="hidden truncate rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium text-muted lg:inline">{title ?? current.label}</span>
          </div>
          <SaveIndicator />
          <div className="mx-1 hidden h-5 w-px bg-line sm:block" />
          <IconButton label={canUndo ? `Undo ${undoLabel}` : "Undo"} shortcut={`${modKey()}Z`} disabled={!canUndo} onClick={undo}>
            <Undo2 />
          </IconButton>
          <IconButton label={canRedo ? `Redo ${redoLabel}` : "Redo"} shortcut={`${modKey()}⇧Z`} disabled={!canRedo} onClick={redo}>
            <Redo2 />
          </IconButton>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1">{actions}</div>
        </header>
        {!letterCount && section !== "handwriting" && section !== "import" && section !== "metrics" && (
          <Link
            href={`/import/handwriting${q}`}
            className="group flex shrink-0 items-center justify-center gap-2 border-b border-honey bg-butter bg-sunlit px-4 py-2 text-[13px] font-medium text-accent"
          >
            <Signature className="size-4" />
            <span className="sm:hidden">No letters yet. Upload your handwriting</span>
            <span className="hidden sm:inline">No letters yet — everything here works on your letters. Start by uploading your handwriting</span>
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
        <main className="relative min-h-0 flex-1">
          <ErrorBoundary label={`${current.label} crashed`}>{children}</ErrorBoundary>
        </main>

        {/* Phone tab bar: the main path, with everything else under More */}
        <nav aria-label="Main steps" className="grid shrink-0 grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
          {MOBILE_TABS.map((id) => {
            const n = PROJECT_NAV.find((x) => x.id === id)!;
            const Icon = n.icon;
            const active = id === section;
            return (
              <Link
                key={id}
                href={`${n.href}${q}`}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-accent" : "text-subtle")}
              >
                <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} />
                {n.short}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className={cn("flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium", MOBILE_TABS.includes(section) ? "text-subtle" : "text-accent")}
          >
            <MenuIcon className="size-5" strokeWidth={1.8} />
            More
          </button>
        </nav>
      </div>
    </div>
  );
}
