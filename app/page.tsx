import type { Metadata } from "next";
import Home from "./home-client";
import { pageMetadata, SITE_URL } from "./seo";

// The home page itself is a client component (home-client.tsx); this server
// wrapper is here so the page can carry its own canonical and structured data.
export const metadata: Metadata = pageMetadata({
  title: "Speak Levantine Arabic with an AI Partner | Sahara",
  description: "Practise real spoken Levantine Arabic with an AI conversation partner. Speak out loud, get corrected, build confidence for real conversations.",
  path: "/",
});

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "Sahara Studio", url: `${SITE_URL}/`, logo: `${SITE_URL}/apple-touch-icon.png` },
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "Sahara Studio", url: `${SITE_URL}/`, inLanguage: "en", publisher: { "@id": `${SITE_URL}/#org` } },
    {
      "@type": "SoftwareApplication",
      name: "Sahara",
      url: `${SITE_URL}/`,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web browser",
      description: "An AI conversation partner for practising spoken Levantine (Palestinian and Jordanian) Arabic out loud.",
      publisher: { "@id": `${SITE_URL}/#org` },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export default function Page() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
    <Home />
  </>;
}
