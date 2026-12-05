import type { Metadata } from "next";
import { Suspense } from "react";
import PreviewPage from "@/components/preview/preview-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: true } };

export default function PreviewRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading specimen preview" />}>
      <PreviewPage />
    </Suspense>
  );
}
