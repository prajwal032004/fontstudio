"use client";

import { ThemeSegmented } from "@/components/theme/theme-toggle";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { useSettings } from "@/stores/settings-store";
import { clearAllData } from "@/lib/storage/db";
import { Logo } from "@/components/layout/logo";
import { ShortcutList } from "@/components/dialogs/shortcuts-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Input, NumberField, Switch } from "@/components/ui/fields";
import { BrowserOnly, Panel, SectionTitle } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";

function SettingsInner() {
  const s = useSettings();
  const [clearOpen, setClearOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-panel">
        <div className="mx-auto flex h-13 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-2 text-xs text-muted hover:text-fg">
              <ArrowLeft className="size-3.5" />
              Dashboard
            </Link>
            <span className="h-4 w-px bg-line" />
            <Logo compact />
            <span className="text-sm font-semibold">Settings &amp; Shortcuts</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw className="size-3.5" />}
            onClick={() => {
              s.reset();
              toast.success("Preferences reset to defaults");
            }}
          >
            Reset defaults
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-2">
        <Panel className="flex flex-col gap-4 p-5">
          <SectionTitle>Editor &amp; Canvas Preferences</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-raised px-3 py-2.5">
            <div>
              <div className="text-xs font-medium text-fg">Appearance</div>
              <div className="text-2xs text-subtle">Light, dark, or follow your system.</div>
            </div>
            <ThemeSegmented />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Grid step (units)">
              <NumberField value={s.gridSize} min={5} max={200} onChange={(gridSize) => s.set({ gridSize })} />
            </Field>
            <Field label="Autosave delay (ms)">
              <NumberField value={s.autosaveDelay} min={200} max={10000} step={100} onChange={(autosaveDelay) => s.set({ autosaveDelay })} />
            </Field>
            <Field label="Arrow nudge (units)">
              <NumberField value={s.nudge} min={1} max={50} onChange={(nudge) => s.set({ nudge })} />
            </Field>
            <Field label="Shift+Arrow nudge">
              <NumberField value={s.bigNudge} min={1} max={200} onChange={(bigNudge) => s.set({ bigNudge })} />
            </Field>
            <Field label="Snap threshold (px)">
              <NumberField value={s.snapThreshold} min={2} max={24} onChange={(snapThreshold) => s.set({ snapThreshold })} />
            </Field>
            <Field label="Default TTF curve tol.">
              <NumberField value={s.quadTolerance} min={0.25} max={5} step={0.25} precision={2} onChange={(quadTolerance) => s.set({ quadTolerance })} />
            </Field>
          </div>
          <Switch checked={s.showCoordinates} onChange={(showCoordinates) => s.set({ showCoordinates })} label="Show live cursor coordinates on canvas" />
          <Switch checked={s.confirmDeletes} onChange={(confirmDeletes) => s.set({ confirmDeletes })} label="Confirm destructive deletions" />
          <Switch checked={s.reduceMotion} onChange={(reduceMotion) => s.set({ reduceMotion })} label="Prefer reduced interface motion" />
          <Field label="Default preview text">
            <Input value={s.previewText} onChange={(e) => s.set({ previewText: e.target.value })} />
          </Field>
        </Panel>

        <Panel className="flex flex-col gap-4 p-5">
          <SectionTitle>Your projects</SectionTitle>
          <p className="text-xs text-subtle">
            There is no account and no server. Projects are kept only in this browser on this device. Use “Export project” to back one up or move it to another device.
          </p>
          <div className="mt-auto border-t border-line pt-4">
            <Button variant="danger" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setClearOpen(true)}>
              Clear all local projects
            </Button>
          </div>
        </Panel>

        <Panel className="p-5 lg:col-span-2">
          <SectionTitle className="mb-3">Keyboard Shortcuts Reference</SectionTitle>
          <ShortcutList />
        </Panel>
      </main>

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear all local projects"
        message="This permanently removes every font project saved in this browser."
        confirmLabel="Clear all data"
        danger
        onConfirm={() => {
          void clearAllData().then(() => {
            toast.success("All projects cleared");
          });
        }}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <BrowserOnly reason="Settings are kept in the browser.">
      <SettingsInner />
    </BrowserOnly>
  );
}
