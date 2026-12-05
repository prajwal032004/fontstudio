/**
 * Site-wide identity. Set NEXT_PUBLIC_SITE_URL to your public domain for canonical URLs and social cards. Set NEXT_PUBLIC_GITHUB_URL (e.g. in Vercel → Project →
 * Settings → Environment Variables) to point the GitHub links at your repo.
 */
function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  // provided automatically by Vercel at build time
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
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
