import Link from "next/link";
import { WORKBOOK_URL } from "./workbook";

// Shared frame for the three public guide pages (/ai-arabic-tutor,
// /arabic-conversation-practice, /speak-levantine-arabic). It reuses the
// grammar-* styles in globals.css.

export { GUIDES } from "./guides";
import { GUIDES } from "./guides";

export type GuideHref = (typeof GUIDES)[number]["href"];

// The homepage's main CTA opens the sign-in modal in place; "/#voices" is the
// homepage's own "Start practising" link and lands on the scenario picker.
export const START_HREF = "/#voices";


export function LandingShell({ current, children }: { current: GuideHref; children: React.ReactNode }) {
  const others = GUIDES.filter((guide) => guide.href !== current);
  return <div className="grammar-page">
    <header className="grammar-topbar">
      <Link className="grammar-brand" href="/">
        <span className="sahra-logo-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <span>Sahara Studio</span>
      </Link>
      <nav aria-label="Sahara Studio">
        <Link href={START_HREF}>Scenarios</Link>
        <a href={WORKBOOK_URL} target="_blank" rel="noopener noreferrer">Arabic Workbook</a>
      </nav>
    </header>
    <main className="grammar-main">
      {children}
      <nav className="grammar-pager" aria-label="More guides">
        {others.map((guide) => <Link key={guide.href} href={guide.href}><small>Read next</small>{guide.label}</Link>)}
      </nav>
    </main>
    <footer className="grammar-footer">
      <p>
        Grammar and exercises live in the <a href={WORKBOOK_URL} target="_blank" rel="noopener noreferrer">Arabic Workbook</a>,
        built on Dania Shaikha&rsquo;s workbook <a href="https://filblad.com" target="_blank" rel="noopener noreferrer">Filblad</a>.
      </p>
      <p>
        <Link href="/">Sahara Studio</Link>
        {GUIDES.map((guide) => <span key={guide.href}> · <Link href={guide.href}>{guide.label}</Link></span>)}
        {" · "}<Link href="/privacy">Privacy</Link>
      </p>
    </footer>
  </div>;
}

export type ArabicLine = { ar: string; say: string; en: string; who?: string };

/** One Arabic line with its Arabizi and English, in the site's grammar style. */
export function Line({ line }: { line: ArabicLine }) {
  return <li className="landing-line">
    {line.who && <span className="landing-line-who">{line.who}</span>}
    <span className="landing-line-ar" lang="ar" dir="rtl">{line.ar}</span>
    <span className="landing-line-say">{line.say}</span>
    <span className="landing-line-en">{line.en}</span>
  </li>;
}

export function StartCta({ children = "Start a free conversation" }: { children?: React.ReactNode }) {
  return <p className="landing-cta">
    <Link className="grammar-button is-solid" href={START_HREF}>{children}</Link>
  </p>;
}

export type Faq = { q: string; a: string };

/** Visible FAQ plus matching FAQPage structured data. Answers are plain text so both stay identical. */
export function FaqSection({ faqs, heading = "FAQ" }: { faqs: Faq[]; heading?: string }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.q,
      acceptedAnswer: { "@type": "Answer", text: faq.a },
    })),
  };
  return <section className="grammar-section" aria-labelledby="faq">
    <h2 id="faq">{heading}</h2>
    <ul className="grammar-rules">
      {faqs.map((faq) => <li key={faq.q}>
        <h3>{faq.q}</h3>
        <p>{faq.a}</p>
      </li>)}
    </ul>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
  </section>;
}
