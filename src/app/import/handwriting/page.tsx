import type { Metadata } from "next";
import { Suspense } from "react";
import HandwritingPage from "@/components/import-tools/handwriting-studio";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Handwriting studio", robots: { index: false, follow: true } };

export default function HandwritingRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading handwriting studio" />}>
      <HandwritingPage />
    </Suspense>
  );
}
