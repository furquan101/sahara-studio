import { pageMetadata } from "../seo";
import type { Metadata } from "next";
import Link from "next/link";

// TEMPLATE: replace the operator, contact address, providers and dates with your
// own before you deploy. This is an example, not legal advice.
// Keep this page in step with the code: when a new service starts receiving
// learner data (or one stops), update "Who helps us run Sahara" below.
// Google's sign-in consent screen links here, so it must stay public.

const LAST_UPDATED = "19 December 2026";
const CONTACT_EMAIL = "privacy@example.com";

export const metadata: Metadata = pageMetadata({
  title: "Privacy policy · Sahara Studio",
  description: "What Sahara Studio collects when you practise Arabic, why, who helps us run it, and your rights.",
  path: "/privacy",
});

const processors: { name: string; what: string; where: string }[] = [
  { name: "Supabase", what: "Your account, sign-in and voice minutes", where: "EU" },
  { name: "Vercel", what: "Hosts the website and the servers behind it", where: "Global, US-based company" },
  { name: "Google (Gemini)", what: "The live voice tutor, translations, and the transcript check after a session", where: "US" },
  { name: "Google (sign-in)", what: "Only if you choose Continue with Google", where: "US" },
  { name: "OpenRouter and the AI model providers it routes to", what: "Your session recap, suggested replies and phrase-card replies, from the text of the conversation", where: "US and other countries" },
  { name: "PostHog", what: "Product analytics, error reports and session replays", where: "EU" },
  { name: "GitHub", what: "Stores feedback you send us, in a private repository", where: "US" },
  { name: "Our email provider", what: "Sends your sign-in emails", where: "US and EU" },
];

export default function PrivacyPage() {
  return (
    <main className="sahra-legal">
      <article>
        <Link className="sahra-legal-back" href="/">← Sahara Studio</Link>
        <p className="sahra-legal-kicker">Privacy policy</p>
        <h1>Your privacy at Sahara Studio</h1>
        <p className="sahra-legal-updated">Last updated {LAST_UPDATED}</p>

        <p>
          Sahara Studio helps you practise spoken Arabic by talking with an AI tutor. Practising out loud is personal,
          so this page explains plainly what we collect, why, who helps us run the service, and what you can ask us to do.
        </p>

        <h2>Who we are</h2>
        <p>
          This copy of Sahara Studio is run by [your name or company, and country], who is responsible for your data
          (the &ldquo;controller&rdquo; under UK data protection law). Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with any question about your data.
        </p>

        <h2>What we collect</h2>
        <h3>Your account</h3>
        <ul>
          <li>Your email address, so we can send you a sign-in link and recognise you.</li>
          <li>If you choose Continue with Google: the name, email address and profile picture Google shares with us. We ask for nothing else from your Google account.</li>
          <li>Your plan, your remaining voice minutes, and when each practice session started and ended, so we can charge the right number of minutes.</li>
        </ul>

        <h3>Your practice sessions</h3>
        <ul>
          <li>
            <strong>Your voice.</strong> While a session is live, your microphone audio goes straight from your browser to
            Google&rsquo;s Gemini service, which plays the tutor. We don&rsquo;t record or keep it on our servers.
          </li>
          <li>
            <strong>The transcript check.</strong> When you press Finish, your side of the conversation is sent once to
            Gemini to produce an accurate transcript. The audio file is deleted from Gemini straight after.
          </li>
          <li>
            <strong>The text of the conversation</strong> is used to translate lines, suggest replies and write your recap.
            Your recap appears in your browser. We don&rsquo;t keep conversation transcripts on our servers.
          </li>
          <li>
            Before a transcript is sent for your recap, we remove anything that looks like an email address or phone number.
          </li>
        </ul>

        <h3>How you use the site</h3>
        <p>
          We use PostHog to understand how people use Sahara and to fix problems: pages visited, buttons clicked, errors,
          your device and browser type, rough location from your IP address, and recordings of how the page was used
          (&ldquo;session replays&rdquo;). Replays hide everything you type into forms. Once you sign in, this activity is
          linked to your account and email address. Our analytics are stored in the EU.
        </p>

        <h3>Feedback you send us</h3>
        <p>
          If you use the feedback button, we keep what you write, any screenshot you choose to attach, and basic details
          such as the page you were on, so we can fix the problem.
        </p>

        <h3>On your device</h3>
        <p>
          Sahara uses cookies to keep you signed in, and your browser&rsquo;s local storage to remember display settings
          such as showing vowel marks or transliteration. Our analytics also store an identifier in your browser.
        </p>

        <h2>Why we use it</h2>
        <ul>
          <li><strong>To provide the service you signed up for:</strong> your account, practice sessions, recaps and minutes.</li>
          <li><strong>Our legitimate interests:</strong> keeping Sahara secure and preventing abuse (for example rate limits), fixing errors, and improving lessons.</li>
        </ul>
        <p>We don&rsquo;t sell your data, and we don&rsquo;t use it for advertising.</p>

        <h2>Who helps us run Sahara</h2>
        <p>These companies process data for us, only to provide their part of the service:</p>
        <div className="sahra-legal-table" role="table" aria-label="Services that process data for Sahara Studio">
          <div role="row" className="sahra-legal-table-head">
            <span role="columnheader">Service</span>
            <span role="columnheader">What for</span>
            <span role="columnheader">Where</span>
          </div>
          {processors.map((processor) => (
            <div role="row" key={processor.name}>
              <span role="cell">{processor.name}</span>
              <span role="cell">{processor.what}</span>
              <span role="cell">{processor.where}</span>
            </div>
          ))}
        </div>
        <p>
          Some of these companies are outside the UK. Where data leaves the UK, it&rsquo;s protected by the safeguards UK law
          requires, such as the UK International Data Transfer Addendum or the UK–US data bridge.
        </p>

        <h2>How long we keep it</h2>
        <ul>
          <li>Your account and minutes: until you ask us to delete your account.</li>
          <li>Live practice audio: not stored by us. Transcript-check audio: deleted from Gemini as soon as the check is done.</li>
          <li>Analytics and session replays: kept by PostHog for its standard retention period, after which they&rsquo;re deleted.</li>
          <li>Feedback: until the issue is resolved and no longer needed.</li>
        </ul>

        <h2>Your rights</h2>
        <p>Under UK data protection law you can ask us to:</p>
        <ul>
          <li>give you a copy of your data</li>
          <li>correct anything that&rsquo;s wrong</li>
          <li>delete your account and data</li>
          <li>stop or limit how we use it, or object to it</li>
          <li>send your data to you in a portable format</li>
        </ul>
        <p>
          Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we&rsquo;ll reply within one month. If
          you&rsquo;re unhappy with how we handle your data, you can complain to the Information Commissioner&rsquo;s Office at{" "}
          <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener noreferrer">ico.org.uk</a>.
        </p>

        <h2>Children</h2>
        <p>Sahara isn&rsquo;t intended for children under 13, and we don&rsquo;t knowingly collect their data.</p>

        <h2>Changes to this policy</h2>
        <p>
          If we change how we use your data, we&rsquo;ll update this page and the date at the top. For significant changes,
          we&rsquo;ll also tell you by email.
        </p>
      </article>
    </main>
  );
}
