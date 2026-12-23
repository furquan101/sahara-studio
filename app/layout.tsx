import type { Metadata } from "next";
import { Geist, Noto_Sans, Noto_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "./seo";
import { FeedbackWidget } from "./feedback/FeedbackWidget";
import { AnalyticsInit } from "./AnalyticsInit";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Latin Noto Sans heads the studio's --font-ui stack. It used to come from a
// Google Fonts @import in globals.css; self-hosting it here removes that
// render-blocking third-party request. preload: false because the landing
// page renders in Geist, so browsers fetch it only on screens that use it.
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

// Not preloaded: at 162 KB it competed with the hero on slow phone networks,
// and no Arabic appears above the fold. It still loads as soon as it is used.
const notoSansArabic = Noto_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Speak Levantine Arabic with an AI Partner | Sahara",
  description: "Practise real spoken Levantine Arabic with an AI conversation partner. Speak out loud, get corrected, build confidence for real conversations.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/favicon.svg",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Speak Levantine Arabic with an AI Partner | Sahara",
    description: "Practise real spoken Levantine Arabic with an AI conversation partner. Speak out loud, get corrected, build confidence for real conversations.",
    siteName: "Sahara Studio",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Sahara Studio — Learn Arabic by talking to Sahara" }],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Speak Levantine Arabic with an AI Partner | Sahara",
    description: "Practise real spoken Levantine Arabic with an AI conversation partner. Speak out loud, get corrected, build confidence for real conversations.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Font variables sit on <html> so :root rules such as --font-ui can
    // reference them. On <body> they would be undefined at :root.
    <html lang="en" className={`${geistSans.variable} ${notoSans.variable} ${notoSansArabic.variable}`}>
      <body className="antialiased">
        {children}
        {/* The feedback tab appears on every page, for guests and members. */}
        <FeedbackWidget />
        <AnalyticsInit />
      </body>
    </html>
  );
}
