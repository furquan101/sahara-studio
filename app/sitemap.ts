import type { MetadataRoute } from "next";
import { SITE_URL as SITE } from "./seo";

// Public pages only. The API and the internal design / test pages stay out (see robots.ts).

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/ai-arabic-tutor`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/arabic-conversation-practice`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/speak-levantine-arabic`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
