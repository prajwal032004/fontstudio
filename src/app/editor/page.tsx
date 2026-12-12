import type { Metadata } from "next";
import { Suspense } from "react";
import LetterEditorClient from "@/components/editor/letter-editor-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Edit letter", robots: { index: false, follow: true } };

export default function EditorPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Opening letter" />}>
      <LetterEditorClient />
    </Suspense>
  );
}
