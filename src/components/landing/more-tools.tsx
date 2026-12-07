"use client";

import { ArrowUpRight, FileStack, Mail, SearchCheck } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Eyebrow, Reveal, trackPointer } from "./primitives";

export const MORE_TOOLS: {
  name: string;
  url: string;
  host: string;
  tagline: string;
  description: string;
  features: string[];
  icon: ReactNode;
  tone: string;
}[] = [
  {
    name: "Crawlora",
    url: "https://crawlora-website.vercel.app",
    host: "crawlora-website.vercel.app",
    tagline: "Enter a URL. Understand everything. Fix everything.",
    description:
      "A free, open-source SEO audit and website checker. Finds technical, SEO, accessibility and AI-search issues, then hands you copy-ready fixes and a prioritised plan.",
    features: ["120+ audit rules", "Prioritised action plan", "Auto-fix metadata, JSON-LD & sitemaps", "CLI · CI · MCP"],
    icon: <SearchCheck />,
    tone: "bg-note-blue border-note-blue-edge text-[#2563eb] dark:text-[#93c5fd]",
  },
  {
    name: "UTLIO",
    url: "https://utilio-six.vercel.app/",
    host: "utilio-six.vercel.app",
    tagline: "Your everyday toolkit — no uploads, ever.",
    description:
      "Free, private browser tools for PDFs, images and everyday tasks. Everything is processed on your device, so your files never leave it.",
    features: ["PDF workspace: merge, split, organise", "Image studio & background removal", "Developer, text & unit tools", "Your own toolkit"],
    icon: <FileStack />,
    tone: "bg-note-lilac border-note-lilac-edge text-[#7c3aed] dark:text-[#d8b4fe]",
  },
  {
    name: "Postcraft",
    url: "https://postcraft-plum.vercel.app/",
    host: "postcraft-plum.vercel.app",
    tagline: "Compose email that reads like it was typeset.",
    description:
      "A free, no-sign-up HTML email composer with 14 templates and a live editor. Send beautiful email straight from your own Gmail, Outlook or SMTP account.",
    features: ["14 email templates", "Live side-by-side preview", "Raw HTML & custom CSS", "Attachments & BCC"],
    icon: <Mail />,
    tone: "bg-butter border-honey text-accent",
  },
];

/** Cross-links to the author's other free, no-login tools. */
export function MoreTools() {
  return (
    <section id="more-tools" className="scroll-mt-20 px-4 pb-16 sm:px-6 lg:pb-24">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto mb-10 max-w-2xl text-center">
          <Eyebrow>From the same maker</Eyebrow>
          <h2 className="font-editorial mt-3 text-balance text-[38px] text-fg sm:text-[52px] lg:text-[60px]">
            More free tools{" "}
            <span className="display-hand hand-accent">by Prajwal</span>
          </h2>
          <p className="mt-3 text-base text-muted">Same promise as Font Studio: free, no login, and private — everything runs in your browser.</p>
        </Reveal>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {MORE_TOOLS.map((t, i) => (
            <Reveal key={t.name} delay={i * 90} className={i === MORE_TOOLS.length - 1 ? "md:col-span-2 lg:col-span-1" : undefined}>
              <a
                href={t.url}
                target="_blank"
                rel="noopener"
                onPointerMove={trackPointer}
                className="glow-card group flex h-full flex-col rounded-[20px] border border-line bg-panel p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-float sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className={cn("flex size-12 items-center justify-center rounded-xl border [&_svg]:size-6", t.tone)}>{t.icon}</span>
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-fg">{t.name}</h3>
                      <p className="font-mono text-2xs text-subtle">{t.host}</p>
                    </div>
                  </div>
                  <span className="flex size-9 items-center justify-center rounded-full border border-line text-muted transition-all group-hover:border-transparent group-hover:bg-primary group-hover:text-on-primary">
                    <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                </div>
                <p className="mt-5 text-[15px] font-semibold text-fg">{t.tagline}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{t.description}</p>
                <ul className="mt-5 flex flex-wrap gap-1.5">
                  {t.features.map((f) => (
                    <li key={f} className="rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] text-muted">
                      {f}
                    </li>
                  ))}
                </ul>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-fg">
                  Open {t.name}
                  <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </a>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
