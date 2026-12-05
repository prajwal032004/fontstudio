import type { Metadata } from "next";
import { Suspense } from "react";
import KerningPage from "@/components/kerning/kerning-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Kerning", robots: { index: false, follow: true } };

export default function KerningRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading kerning editor" />}>
      <KerningPage />
    </Suspense>
  );
}
