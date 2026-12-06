import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/toast";
import { THEME_SCRIPT } from "@/lib/theme";
import { SITE } from "@/lib/site";
import "./globals.css";

/** UI and display face (Google Fonts, SIL OFL). */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
/** Numbers, code and coordinates (Google Fonts, SIL OFL). */
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });
/** Editorial display serif for landing headlines (SIL OFL). */
const editorial = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-editorial", display: "swap" });

/**
 * Brand display face, drawn by the project author. It is used only to render
 * the site's own UI and is never offered as a download or loaded into the
 * editor. It contains lowercase a–z and space only, so `unicode-range` limits
 * it to those characters and everything else falls back to the UI font.
 */
const brandHand = localFont({
  src: "./fonts/brand-hand.woff2",
  variable: "--font-hand",
  display: "swap",
  preload: true,
  declarations: [{ prop: "unicode-range", value: "U+0020, U+0061-007A" }],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "Font Studio — Turn your handwriting into a font (free, no login)",
    template: "%s · Font Studio",
  },
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: SITE.author, url: SITE.authorUrl }],
  creator: SITE.author,
  publisher: SITE.author,
  category: "design",
  keywords: [
    "handwriting to font",
    "handwriting font maker",
    "make a font from handwriting",
    "font maker",
    "font creator",
    "free font maker online",
    "create your own font",
    "custom font",
    "my handwriting as a font",
    "TTF generator",
    "OTF",
    "WOFF2",
    "font editor",
    "glyph editor",
    "open source font editor",
    "typeface design",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE.name,
    url: "/",
    locale: "en_US",
    title: "Turn your handwriting into a real font — Font Studio",
    description: "Upload a photo of your handwriting and download an installable TTF, OTF, WOFF or WOFF2 font. Free, open source, no login.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Turn your handwriting into a real font — Font Studio",
    description: "Free & open-source font maker that runs in your browser. No login, nothing uploaded.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
  verification: { google: "N5z16EW8tGD83J0Mc6vgz1sFqCllk7oVyvOQSNYjanU" },
  other: { "msapplication-TileColor": "#1a1a1d" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${brandHand.variable} ${inter.variable} ${jetbrains.variable} ${editorial.variable} h-full antialiased`}
    >
      <head>
        {/* Applies the saved light/dark theme before first paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
