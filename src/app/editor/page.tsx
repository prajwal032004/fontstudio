"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadingScreen } from "@/components/ui/misc";

/** The glyph editor moved to /svg-editor; keep old links working. */
function Redirect() {
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const q = params.toString();
    router.replace(`/svg-editor${q ? `?${q}` : ""}`);
  }, [params, router]);
  return <LoadingScreen label="Opening SVG editor" />;
}

export default function EditorRedirect() {
  return (
    <Suspense fallback={<LoadingScreen label="Opening SVG editor" />}>
      <Redirect />
    </Suspense>
  );
}
