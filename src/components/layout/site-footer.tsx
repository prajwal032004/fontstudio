"use client";

import Link from "next/link";
import { ArrowUp, ArrowUpRight, Heart } from "lucide-react";
import { ThemeSegmented } from "@/components/theme/theme-toggle";
import { SITE } from "@/lib/site";
import { GithubIcon } from "@/components/landing/primitives";
import { Logo } from "./logo";

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "How it works", href: "#how" },
      { label: "Your projects", href: "#projects" },
      { label: "Font tester", href: "#tester" },
      { label: "SVG editor", href: "/svg-editor" },
      { label: "Settings", href: "/settings" },
    ],
  },
  {
    title: "Open source",
    links: [
      { label: "Source code", href: SITE.github, external: true },
      { label: "Report an issue", href: `${SITE.github}/issues`, external: true },
      { label: "Contribute", href: `${SITE.github}/blob/main/CONTRIBUTING.md`, external: true },
      { label: `${SITE.license} License`, href: `${SITE.github}/blob/main/LICENSE`, external: true },
    ],
  },
  {
    title: "More tools",
    links: [
      { label: "Crawlora — SEO audit", href: "https://crawlora-website.vercel.app", external: true },
      { label: "UTLIO — PDF & image tools", href: "https://utilio-six.vercel.app/", external: true },
      { label: "Postcraft — email composer", href: "https://postcraft-plum.vercel.app/", external: true },
      { label: "Free SVG editor", href: "/svg-editor" },
    ],
  },
  {
    title: "Formats",
    links: [
      { label: "TrueType (.ttf)", href: "#features" },
      { label: "OpenType (.otf)", href: "#features" },
      { label: "WOFF & WOFF2", href: "#features" },
      { label: "Project files (.json)", href: "#projects" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-line bg-raised">
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-16 sm:px-6">
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
              A free, open-source font studio that runs entirely in your browser. No login, no uploads, no limits.
            </p>
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="group mt-6 inline-flex items-center gap-2.5 rounded-sm border border-line-strong bg-panel px-3.5 py-2 text-[13px] font-medium text-fg shadow-card transition-colors hover:bg-hover"
            >
              <GithubIcon />
              <span>Star the repo on GitHub</span>
              <ArrowUpRight className="size-3.5 text-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-fg">{col.title}</h3>
              <ul className="mt-4 flex flex-col gap-2.5">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.external ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1 text-sm text-subtle transition-colors hover:text-fg">
                        {l.label}
                        <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-60" />
                      </a>
                    ) : l.href.startsWith("#") ? (
                      <a href={l.href} className="text-sm text-subtle transition-colors hover:text-fg">{l.label}</a>
                    ) : (
                      <Link href={l.href} className="text-sm text-subtle transition-colors hover:text-fg">{l.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* oversized wordmark */}
        <div aria-hidden className="font-editorial pointer-events-none mt-16 select-none whitespace-nowrap text-center text-[19vw] italic leading-[0.85] text-fg/[0.07] lg:text-[220px]">
          Font Studio
        </div>

        <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-line pt-6 text-xs text-subtle sm:flex-row">
          <p className="flex flex-wrap items-center justify-center gap-1.5">
            © {SITE.year} · Made with <Heart className="size-3.5 fill-danger text-danger" aria-label="love" /> by
            <a href={SITE.authorUrl} target="_blank" rel="noreferrer" className="font-medium text-fg underline-offset-4 hover:underline">
              {SITE.author}
            </a>
            · Open source under the {SITE.license} License
          </p>
          <div className="flex items-center gap-3">
          <ThemeSegmented />
          <a href="#top" className="group inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-hover hover:text-fg">
            Back to top <ArrowUp className="size-3.5 transition-transform group-hover:-translate-y-0.5" />
          </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
