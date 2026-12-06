import type { Metadata } from "next";
import { Suspense } from "react";
import SvgEditorClient from "@/components/editor/svg-editor-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = {
  title: "Free online SVG editor",
  description:
    "Draw or open an SVG and edit its paths right in your browser: pen, brush, point editing, flip, rotate and clean-up. Download the SVG or drop it straight into a font letter. Free, no login.",
  alternates: { canonical: "/svg-editor" },
};

export default function SvgEditorPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Opening SVG editor" />}>
      <SvgEditorClient />
    </Suspense>
  );
}
