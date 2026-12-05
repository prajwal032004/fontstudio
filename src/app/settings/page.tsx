import type { Metadata } from "next";
import { Suspense } from "react";
import SettingsPage from "@/components/settings/settings-client";
import { LoadingScreen } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Settings", description: "Theme, editor and canvas preferences for Font Studio." };

export default function SettingsRoute() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading settings" />}>
      <SettingsPage />
    </Suspense>
  );
}
