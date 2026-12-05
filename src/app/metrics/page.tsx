import type { Metadata } from "next";
import { Suspense } from "react";
import MetricsPage from "@/components/metrics/metrics-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Font info & metrics", robots: { index: false, follow: true } };

export default function MetricsRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading metrics" />}>
      <MetricsPage />
    </Suspense>
  );
}
