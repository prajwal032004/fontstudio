"use client";

import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Reveal, trackPointer } from "./primitives";

export const MORE_TOOLS: {
  name: string;
  url: string;
  host: string;
  tagline: string;
  description: string;
  features: string[];
  /** Short label for the footer link. */
  short: string;
  /** The site's own favicon, saved in public/sites. */
  icon: string;
}[] = [
  {
    name: "Billuxe",
    url: "https://billuxe-website.vercel.app/",
    host: "billuxe-website.vercel.app",
    tagline: "A beautiful way to get paid.",
    description:
      "Design invoices, quotes, receipts and purchase orders in your browser. GST is worked out as you type, and the PDF matches the page you see.",
    features: ["60 invoice designs", "GST built in", "153 currencies", "Upload your own font"],
    short: "invoice studio",
    icon: "/sites/billuxe.svg",
  },
  {
    name: "Compress Studio",
    url: "https://compress-studio-pi.vercel.app/",
    host: "compress-studio-pi.vercel.app",
    tagline: "Compress your files. Keep what matters.",
    description:
      "Make images and videos smaller, resize them or convert them to another format. It all happens on your device, with no uploads and no watermark.",
    features: ["JPG, PNG, WebP & AVIF", "MP4, MOV & WebM", "Bulk compress to ZIP", "Side-by-side compare"],
    short: "image & video compressor",
    icon: "/sites/compress-studio.svg",
  },
  {
    name: "Crawlora",
    url: "https://crawlora-website.vercel.app/",
    host: "crawlora-website.vercel.app",
    tagline: "Enter a URL. Understand everything. Fix everything.",
    description:
      "A free, open-source SEO audit and website checker. Finds technical, SEO, accessibility and AI-search issues, then hands you copy-ready fixes and a prioritised plan.",
    features: ["120+ audit rules", "Prioritised action plan", "Auto-fix metadata, JSON-LD & sitemaps", "CLI · CI · MCP"],
    short: "SEO audit",
    icon: "/sites/crawlora.svg",
  },
  {
    name: "UTLIO",
    url: "https://utilio-six.vercel.app/",
    host: "utilio-six.vercel.app",
    tagline: "Your everyday toolkit — no uploads, ever.",
    description:
      "Free, private browser tools for PDFs, images and everyday tasks. Everything is processed on your device, so your files never leave it.",
    features: ["PDF workspace: merge, split, organise", "Image studio & background removal", "Developer, text & unit tools", "Your own toolkit"],
    short: "PDF & image tools",
    icon: "/sites/utlio.svg",
  },
  {
    name: "Postcraft",
    url: "https://postcraft-plum.vercel.app/",
    host: "postcraft-plum.vercel.app",
    tagline: "Compose email that reads like it was typeset.",
    description:
      "A free, no-sign-up HTML email composer with 14 templates and a live editor. Send beautiful email straight from your own Gmail, Outlook or SMTP account.",
    features: ["14 email templates", "Live side-by-side preview", "Raw HTML & custom CSS", "Attachments & BCC"],
    short: "email composer",
    icon: "/sites/postcraft.svg",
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
          <p className="mt-3 text-balance text-base text-muted">Five more websites to bill, shrink, check, convert and send your work. All free, with no login.</p>
        </Reveal>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          {MORE_TOOLS.map((t, i) => (
            <Reveal key={t.name} delay={i * 90} className={cn(i < 3 ? "lg:col-span-2" : "lg:col-span-3", i === MORE_TOOLS.length - 1 && "md:col-span-2")}>
              <a
                href={t.url}
                target="_blank"
                rel="noopener"
                onPointerMove={trackPointer}
                className="glow-card group flex h-full flex-col rounded-[20px] border border-line bg-panel p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-float sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Image src={t.icon} alt="" width={48} height={48} className="size-12 shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold tracking-tight text-fg">{t.name}</h3>
                      <p className="break-all font-mono text-2xs text-subtle">{t.host}</p>
                    </div>
                  </div>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line text-muted transition-all group-hover:border-transparent group-hover:bg-primary group-hover:text-on-primary">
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
                <span className="mt-auto inline-flex pt-6 items-center gap-1.5 text-sm font-medium text-fg">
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
