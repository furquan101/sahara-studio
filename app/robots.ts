import type { MetadataRoute } from "next";
import { SITE_URL as SITE } from "./seo";

// Keep crawlers out of the API.
const PRIVATE = [
  "/api/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
