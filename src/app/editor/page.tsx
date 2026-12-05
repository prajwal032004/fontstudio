import type { Metadata } from "next";
import { Suspense } from "react";
import EditorWorkspace from "@/components/editor/editor-workspace";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Glyph editor", robots: { index: false, follow: true } };

export default function EditorPageRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading glyph editor" />}>
      <EditorWorkspace />
    </Suspense>
  );
}
