import { pageMetadata } from "../seo";
import type { Metadata } from "next";
import Link from "next/link";
import { WORKBOOK_URL } from "../landing/workbook";
import { FaqSection, LandingShell, Line, StartCta, type Faq } from "../landing/LandingShell";
import { scenarios, type ScenarioCategory } from "../scenarios";

export const metadata: Metadata = pageMetadata({
  title: "AI Arabic Tutor for Spoken Levantine Arabic | Sahara",
  description: "Practise spoken Palestinian and Jordanian Arabic out loud with an AI tutor. Real scenarios, gentle corrections, spoken replies. Try a free conversation.",
  path: "/ai-arabic-tutor",
});

const CATEGORIES: ScenarioCategory[] = ["Food & shopping", "Travel & transport", "Friends & family", "Everyday life"];

const faqs: Faq[] = [
  {
    q: "Which AI is best for learning Arabic?",
    a: "It depends on what you want from it. A general chatbot is good at explaining a grammar point or translating a sentence, but it usually writes in Modern Standard Arabic and you read the answer rather than speak. If your goal is talking, look for a tutor that listens to you, answers out loud in the dialect you want, and keeps the conversation simple enough for your level. Sahara is built for that one job: spoken Levantine Arabic, practised by voice.",
  },
  {
    q: "Is Sahara MSA or dialect?",
    a: "Dialect. Sahara speaks everyday Palestinian Arabic as it sounds in Ramallah and Jerusalem, and two scenes use Jordanian wording from Amman. The tutor is told to avoid formal words such as أريد (ureedu) and ماذا (maadha), and to use بدي (biddi) and شو (shu) instead.",
  },
  {
    q: "Can AI replace a human tutor?",
    a: "No. A good human tutor plans lessons around you, explains why something is wrong, and brings culture and stories that an AI can't. Sahara is for the speaking practice in between: the repetition of ordering, asking and answering that takes up expensive lesson time.",
  },
  {
    q: "Is it free to try?",
    a: "Yes. Sahara is free. Every account gets 10 voice minutes a month, enough for one full scenario, and they renew each month.",
  },
];

export default function AiArabicTutorPage() {
  const total = scenarios.length;
  return <LandingShell current="/ai-arabic-tutor">
    <header className="grammar-hero">
      <p className="grammar-kicker"><span lang="ar" dir="rtl">احكي عربي</span> · AI Arabic tutor</p>
      <h1>Practise spoken Levantine Arabic with an AI tutor</h1>
      <p className="grammar-lead">Sahara is a voice tutor for the Arabic people speak in Palestine and Jordan. You pick a real situation, such as buying fruit at the market or taking a taxi, and talk it through out loud. The tutor answers in spoken Arabic and helps in English when you get stuck.</p>
      <StartCta />
    </header>

    <section className="grammar-section" aria-labelledby="how">
      <h2 id="how">How a Sahara conversation works</h2>
      <ol className="grammar-rules landing-steps">
        <li>
          <h3>1. Choose a scenario</h3>
          <p>Each one has a short goal, like &ldquo;Order coffee exactly how you like it, then pay.&rdquo; You can also type your own topic and Sahara builds a conversation around it.</p>
        </li>
        <li>
          <h3>2. Speak out loud</h3>
          <p>The tutor opens in Arabic and you reply by voice. Mixing in English is fine. If you freeze, there are translations, hint cards and suggested replies on screen.</p>
        </li>
        <li>
          <h3>3. Read your recap</h3>
          <p>When you finish, you get a short recap: the useful phrases you managed to say, what went well, and one line to try again next time.</p>
        </li>
      </ol>
    </section>

    <section className="grammar-section" aria-labelledby="levantine">
      <h2 id="levantine">Levantine, not textbook Arabic</h2>
      <p>Most courses teach Modern Standard Arabic (MSA), the Arabic of news and books. Nobody uses it to ask a friend what they&rsquo;re up to. Here is the same question in both:</p>
      <ul className="landing-lines">
        <Line line={{ who: "MSA", ar: "ماذا تفعل؟", say: "maadha taf3al?", en: "What are you doing?" }} />
        <Line line={{ who: "Levantine", ar: "شو بتعمل؟", say: "shu bti3mal?", en: "What are you doing?" }} />
      </ul>
      <p>Sahara only speaks the second kind. You hear بدي (biddi, I want) where a textbook has أريد (ureedu), and هلّق (halla2, now) where it has الآن (al-aan).</p>
    </section>

    <section className="grammar-section" aria-labelledby="scenarios">
      <h2 id="scenarios">Scenarios you can practise</h2>
      <p>There are {total} scenarios, from complete beginner (A1) to intermediate (B1). Most take between 6 and 9 minutes.</p>
      {CATEGORIES.map((category) => <div className="landing-scenario-group" key={category}>
        <h3>{category}</h3>
        <ul className="landing-chips">
          {scenarios.filter((scenario) => scenario.category === category).map((scenario) => <li key={scenario.id}>
            {scenario.title} <small>{scenario.level}</small>
          </li>)}
        </ul>
      </div>)}
    </section>

    <section className="grammar-section" aria-labelledby="corrections">
      <h2 id="corrections">Corrections and help when you&rsquo;re stuck</h2>
      <p>Corrections happen inside the conversation, the way a patient friend would do it. When you say something that doesn&rsquo;t quite work, the tutor tells you what did work, offers one natural way to say it, and lets you try again. It doesn&rsquo;t stop for a grammar lecture unless you ask for one.</p>
      <p>You can ask for help in English at any point (&ldquo;how do I say I&rsquo;m still learning?&rdquo;). The tutor answers briefly in English, gives you the Arabic phrase, and invites you to say it.</p>
      <p>Sahara is spoken practice, so you don&rsquo;t type Arabic or Arabizi during a conversation. If you want written practice, the exercises in the <a className="grammar-link" href={WORKBOOK_URL} target="_blank" rel="noopener noreferrer">Arabic Workbook</a> check your answers as you type, in Arabic letters or Arabizi.</p>
    </section>

    <section className="grammar-section" aria-labelledby="cost">
      <h2 id="cost">What it costs</h2>
      <p>Sahara is free. Every account gets 10 minutes of live conversation a month, and they renew each month.</p>
      <StartCta />
    </section>

    <FaqSection faqs={faqs} />

    <aside className="grammar-workbook">
      <div>
        <p className="grammar-kicker">Want the grammar too?</p>
        <h2>Learn the rules in the Arabic Workbook</h2>
        <p>Sahara is for speaking. Verb tables, exercises and audio live in the Arabic Workbook. Start with the <a className="grammar-link" href={`${WORKBOOK_URL}/grammar/present-tense`} target="_blank" rel="noopener noreferrer">present tense</a>, or read our <Link className="grammar-link" href="/speak-levantine-arabic">practice-first plan</Link>.</p>
      </div>
      <a className="grammar-button is-solid" href={`${WORKBOOK_URL}/grammar`} target="_blank" rel="noopener noreferrer">Open the workbook</a>
    </aside>
  </LandingShell>;
}
