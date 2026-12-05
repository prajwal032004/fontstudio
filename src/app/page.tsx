import { Suspense } from "react";
import { SITE } from "@/lib/site";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { LoadingScreen } from "@/components/ui/misc";

/** Structured data so search engines understand what the app is and that it is free. */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "@id": `${SITE.url}/#app`,
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires JavaScript and a modern browser",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      license: "https://opensource.org/licenses/MIT",
      author: { "@type": "Person", name: SITE.author, url: SITE.authorUrl },
      featureList: [
        "Convert a photo of handwriting into a font",
        "Automatic letter detection and tracing",
        "Vector Bézier glyph editor",
        "Generate bold and italic styles",
        "Kerning and spacing",
        "Export TTF, OTF, WOFF and WOFF2",
        "Works offline in the browser, no login",
      ],
      screenshot: `${SITE.url}/opengraph-image.png`,
    },
    {
      "@type": "SoftwareSourceCode",
      name: SITE.name,
      codeRepository: SITE.github,
      programmingLanguage: "TypeScript",
      license: "https://opensource.org/licenses/MIT",
    },
    {
      "@type": "HowTo",
      name: "How to turn your handwriting into a font",
      totalTime: "PT10M",
      step: [
        { "@type": "HowToStep", name: "Write", text: "Write your letters on white paper with a dark pen, then take a photo or scan it." },
        { "@type": "HowToStep", name: "Detect", text: "Upload the photo; Font Studio cleans the image and finds every character." },
        { "@type": "HowToStep", name: "Confirm", text: "Type the characters line by line so each shape maps to the right letter." },
        { "@type": "HowToStep", name: "Download", text: "Fine-tune spacing and curves, preview, then download an installable font." },
      ],
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Suspense fallback={<LoadingScreen label="Loading Font Studio" />}>
        <DashboardClient />
      </Suspense>
    </>
  );
}
