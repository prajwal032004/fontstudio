"use client";

import { Dialog } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/fields";
import { modKey } from "@/lib/utils";

export interface ShortcutGroup {
  title: string;
  items: { keys: string[]; label: string }[];
}

export function shortcutGroups(): ShortcutGroup[] {
  const m = modKey();
  return [
    {
      title: "Project",
      items: [
        { keys: [m, "S"], label: "Save now" },
        { keys: [m, "Z"], label: "Undo" },
        { keys: [m, "⇧", "Z"], label: "Redo" },
        { keys: [m, "Y"], label: "Redo (alternative)" },
        { keys: ["?"], label: "Show keyboard shortcuts" },
      ],
    },
    {
      title: "Tools",
      items: [
        { keys: ["V"], label: "Select / edit nodes" },
        { keys: ["T"], label: "Transform (scale, rotate)" },
        { keys: ["P"], label: "Pen (Bézier)" },
        { keys: ["B"], label: "Brush (freehand)" },
        { keys: ["L"], label: "Line" },
        { keys: ["R"], label: "Rectangle" },
        { keys: ["E"], label: "Ellipse" },
        { keys: ["H"], label: "Hand (pan)" },
      ],
    },
    {
      title: "Canvas",
      items: [
        { keys: ["Space", "drag"], label: "Pan" },
        { keys: ["+"], label: "Zoom in" },
        { keys: ["−"], label: "Zoom out" },
        { keys: [m, "0"], label: "Fit glyph to window" },
        { keys: ["G"], label: "Toggle grid" },
        { keys: ["F"], label: "Toggle filled preview" },
        { keys: ["Esc"], label: "Cancel operation / deselect" },
        { keys: ["Enter"], label: "Finish open pen path" },
      ],
    },
    {
      title: "Editing",
      items: [
        { keys: ["Delete"], label: "Delete selected nodes or contours" },
        { keys: ["←↑→↓"], label: "Nudge selection (⇧ for ×10)" },
        { keys: [m, "A"], label: "Select all" },
        { keys: [m, "C"], label: "Copy paths" },
        { keys: [m, "X"], label: "Cut paths" },
        { keys: [m, "V"], label: "Paste paths" },
        { keys: [m, "D"], label: "Duplicate selection" },
        { keys: ["Double-click"], label: "Node: toggle smooth/corner · Segment: add node" },
        { keys: ["Alt", "drag handle"], label: "Break handle symmetry" },
        { keys: ["⇧", "drag"], label: "Constrain angle / proportions" },
        { keys: ["[", "]"], label: "Previous / next glyph" },
      ],
    },
  ];
}

export function ShortcutList({ columns = 2 }: { columns?: number }) {
  return (
    <div className={columns === 2 ? "grid gap-x-8 gap-y-6 sm:grid-cols-2" : "grid gap-6"}>
      {shortcutGroups().map((g) => (
        <section key={g.title}>
          <h3 className="mb-2 text-2xs font-semibold uppercase tracking-[0.08em] text-subtle">{g.title}</h3>
          <ul className="flex flex-col">
            {g.items.map((it) => (
              <li key={it.label} className="flex items-center justify-between gap-4 border-b border-line/70 py-1.5 text-[13px] last:border-0">
                <span className="text-muted">{it.label}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {it.keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" description="Shortcuts are disabled while typing in a text field." size="lg">
      <div className="px-5 py-4">
        <ShortcutList />
      </div>
    </Dialog>
  );
}
