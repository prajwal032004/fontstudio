import type { Metadata } from "next";
import { Suspense } from "react";
import FilesImportPage from "@/components/import-tools/files-import-studio";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "SVG & image import", robots: { index: false, follow: true } };

export default function FilesImportRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading SVG and image importer" />}>
      <FilesImportPage />
    </Suspense>
  );
}
