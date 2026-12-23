import type { Metadata } from "next";

// Shared search and sharing metadata. Next replaces (doesn't merge) a parent's
// openGraph and twitter objects, so every page that sets its own title must set
// these too, or it shares with the home page's title and description.
// Set NEXT_PUBLIC_SITE_URL to your live host so canonicals and the sitemap use it.
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const OG_IMAGE = { url: "/og-image.png", width: 1200, height: 630, alt: "Sahara Studio — Learn Arabic by talking to Sahara" };

export function pageMetadata({ title, description, path, canonical }: { title: string; description: string; path: string; canonical?: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: canonical ?? path },
    openGraph: { title, description, url: canonical ?? path, siteName: "Sahara Studio", images: [OG_IMAGE], locale: "en_US", type: "website" },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}

// Internal, design and test pages: reachable, but kept out of search results.
export const NOINDEX: Metadata = { robots: { index: false, follow: false } };
