import type { Metadata } from "next";
import { Suspense } from "react";
import GlyphManagerPage from "@/components/glyphs/glyph-manager-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Letters", robots: { index: false, follow: true } };

export default function GlyphsRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading glyph manager" />}>
      <GlyphManagerPage />
    </Suspense>
  );
}
