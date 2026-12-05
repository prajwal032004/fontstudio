/**
 * Site-wide identity. Set NEXT_PUBLIC_SITE_URL to your public domain for canonical URLs and social cards. Set NEXT_PUBLIC_GITHUB_URL (e.g. in Vercel → Project →
 * Settings → Environment Variables) to point the GitHub links at your repo.
 */
/** Public production URL — used for canonical links, Open Graph images, sitemap and robots. */
export const PRODUCTION_URL = "https://fontstudio-website.vercel.app";

function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  // Always point search engines and social cards at production, even from preview deploys.
  return PRODUCTION_URL;
}

export const SITE = {
  name: "Font Studio",
  url: siteUrl(),
  description:
    "Free, open-source font maker. Turn your handwriting into a real font: upload a photo of your letters, fine-tune every curve, add bold and italic, and download installable TTF, OTF, WOFF and WOFF2 files. No login — everything runs in your browser.",
  tagline: "Turn your handwriting into a real font",
  author: "Prajwal",
  authorUrl: process.env.NEXT_PUBLIC_AUTHOR_URL || "https://github.com/prajwal032004",
  github: process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/prajwal032004/fontstudio",
  license: "MIT",
  year: new Date().getFullYear(),
} as const;
