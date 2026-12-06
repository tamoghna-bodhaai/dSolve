import type { Metadata, Viewport } from "next";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Serif } from "next/font/google";
import "./globals.css";

/**
 * Three roles from one family. The serif is not a stylistic flourish: KaTeX
 * sets mathematics in Computer Modern, and inline math inside a geometric sans
 * paragraph always looks pasted in. Plex Serif sits beside it without a seam.
 */
const sans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const serif = IBM_Plex_Serif({
  variable: "--font-plex-serif",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const mono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "dSolve — photograph a question, get the working",
  description:
    "Photograph a maths, physics or chemistry question and get a step-by-step solution with diagrams. Class 6 to JEE and NEET.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Students pinch-zoom equations. Never lock that off.
  maximumScale: 5,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${serif.variable} ${mono.variable} h-full antialiased`}
      // The boot script below writes `data-theme` before React hydrates, so
      // the server markup and the live DOM necessarily differ here.
      suppressHydrationWarning
    >
      <head>
        {/* Must run before first paint: a stored dark preference applied after
            hydration is a full-page white flash on every single load. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
