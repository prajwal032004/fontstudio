import type { Metadata } from "next";
import { Suspense } from "react";
import ExportPage from "@/components/export/export-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Export", robots: { index: false, follow: true } };

export default function ExportRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading export workspace" />}>
      <ExportPage />
    </Suspense>
  );
}
