import { pageMetadata } from "../seo";
import type { Metadata } from "next";
import Link from "next/link";
import { WORKBOOK_URL } from "../landing/workbook";
import { FaqSection, LandingShell, Line, StartCta, type ArabicLine, type Faq } from "../landing/LandingShell";

export const metadata: Metadata = pageMetadata({
  title: "How to Speak Levantine Arabic: Practice Plan | Sahara",
  description: "A practice-first plan to learn spoken Levantine Arabic: sounds and survival phrases, then the present and future tenses, speaking out loud from day one.",
  path: "/speak-levantine-arabic",
});

const sounds: { letter: string; arabizi: string; note: string }[] = [
  { letter: "ع", arabizi: "3", note: "A tight sound from the throat, as in عربي (3arabi, Arabic)." },
  { letter: "ح", arabizi: "7", note: "A breathy h, as if fogging a mirror, as in حلو (7ilu, nice)." },
  { letter: "خ", arabizi: "5 or kh", note: "Like the ch in Scottish loch, as in خبز (5ubz, bread)." },
  { letter: "ق / ء", arabizi: "2", note: "In city Palestinian speech ق is often a glottal stop, so قهوة is 2ahwe (coffee)." },
];

const survival: ArabicLine[] = [
  { ar: "مرحبا، كيفك؟", say: "Mar7aba, keefak?", en: "Hi, how are you? (to a man; keefik to a woman)" },
  { ar: "بدي قهوة، لو سمحت.", say: "Biddi 2ahwe, law sama7t.", en: "I’d like a coffee, please." },
  { ar: "بقديش هاد؟", say: "B2addeish haad?", en: "How much is this?" },
  { ar: "وين الحمام؟", say: "Wein il-7ammaam?", en: "Where is the toilet?" },
  { ar: "ممكن تحكيها شوي شوي؟", say: "Mumkin ti7keeha shway shway?", en: "Can you say it slowly?" },
  { ar: "أنا لسه بتعلّم.", say: "Ana lissa bat3allam.", en: "I’m still learning." },
  { ar: "يسلمو، شكراً.", say: "Yislamo, shukran.", en: "Thanks so much." },
];

const faqs: Faq[] = [
  {
    q: "Should I learn MSA or Levantine Arabic first?",
    a: "If your goal is talking to people in Palestine, Jordan, Lebanon or Syria, start with Levantine. Modern Standard Arabic is what you need for news, books and formal writing, and you can add it later. Many words are shared, so the work carries over.",
  },
  {
    q: "Can I learn to speak Arabic on my own?",
    a: "You can get a long way on your own if you speak out loud every day. Use a workbook for grammar, an AI partner such as Sahara for daily speaking, and, when you can, a human tutor or friend to talk to.",
  },
  {
    q: "How long does it take to speak Levantine Arabic?",
    a: "It depends on where you start, how often you speak and what you mean by speaking. Simple everyday exchanges come first, and with regular speaking practice they can arrive within months. Holding a long, relaxed conversation takes much longer.",
  },
  {
    q: "Do I need to learn the Arabic alphabet?",
    a: "It helps, but you can start speaking before you can read. Arabizi, which writes Arabic with Latin letters and numbers such as 3 for ع and 7 for ح, lets you note down phrases from day one. The Arabic Workbook accepts both.",
  },
];

export default function SpeakLevantineArabicPage() {
  return <LandingShell current="/speak-levantine-arabic">
    <header className="grammar-hero">
      <p className="grammar-kicker"><span lang="ar" dir="rtl">كيف تحكي عربي</span> · Practice plan</p>
      <h1>How to speak Levantine Arabic: a practice-first plan</h1>
      <p className="grammar-lead">A six-week plan for learning to speak spoken Arabic as it&rsquo;s used in Palestine and Jordan. It puts speaking first and grammar second, and points you to the Arabic Workbook for the grammar itself.</p>
    </header>

    <section className="grammar-section" aria-labelledby="spoken-vs-msa">
      <h2 id="spoken-vs-msa">Spoken Arabic vs MSA: pick spoken if your goal is talking</h2>
      <p>Arabic has a formal standard, Modern Standard Arabic (MSA), and spoken dialects that people use day to day. Levantine is the dialect group of Palestine, Jordan, Lebanon and Syria. If you learn only MSA, you&rsquo;ll be understood, but you&rsquo;ll sound like a news reader and struggle to follow replies.</p>
      <ul className="landing-lines">
        <Line line={{ who: "MSA", ar: "ماذا تفعل؟", say: "maadha taf3al?", en: "What are you doing?" }} />
        <Line line={{ who: "Levantine", ar: "شو بتعمل؟", say: "shu bti3mal?", en: "What are you doing?" }} />
      </ul>
      <p>This plan follows the Palestinian variety, which Sahara speaks.</p>
    </section>

    <section className="grammar-section" aria-labelledby="weeks-1-2">
      <h2 id="weeks-1-2">Weeks 1–2: sounds and survival phrases</h2>
      <p>Spend the first two weeks on the sounds English doesn&rsquo;t have and on a small set of phrases you can use straight away. Learn them as whole chunks; you don&rsquo;t need to know how they&rsquo;re built yet.</p>
      <div className="grammar-table-scroll">
        <table className="grammar-table">
          <thead><tr><th scope="col">Letter</th><th scope="col">Arabizi</th><th scope="col">How it sounds</th></tr></thead>
          <tbody>
            {sounds.map((sound) => <tr key={sound.letter}>
              <th scope="row"><span lang="ar" dir="rtl">{sound.letter}</span></th>
              <td>{sound.arabizi}</td>
              <td>{sound.note}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <h3 className="landing-subhead">Phrases to learn first</h3>
      <ul className="landing-lines">
        {survival.map((line) => <Line key={line.ar} line={line} />)}
      </ul>
      <p>For more, the Arabic Workbook has a page of <a className="grammar-link" href={`${WORKBOOK_URL}/learn/levantine-arabic-phrases`} target="_blank" rel="noopener noreferrer">everyday Levantine Arabic phrases</a>.</p>
    </section>

    <section className="grammar-section" aria-labelledby="weeks-3-6">
      <h2 id="weeks-3-6">Weeks 3–6: the present tense with b-, and رح for the future</h2>
      <p>Two pieces of grammar let you say most of what you need. The everyday present tense starts with b-, so بتعمل (bti3mal) is &ldquo;you do&rdquo; or &ldquo;you&rsquo;re doing&rdquo;. For the future you put رح (ra7) in front of the verb, as in شو رح تعمل بكرا؟ (shu ra7 ti3mal bukra?, what will you do tomorrow?).</p>
      <p>Learn the forms from the workbook, then use them in conversation the same week:</p>
      <ul className="grammar-rules">
        <li>
          <h3><a className="grammar-link" href={`${WORKBOOK_URL}/grammar/present-tense`} target="_blank" rel="noopener noreferrer">Present tense with b-</a></h3>
          <p>Conjugation tables, audio and practice for 12 everyday verbs. Then try Sahara&rsquo;s Present tense scenario.</p>
        </li>
        <li>
          <h3><a className="grammar-link" href={`${WORKBOOK_URL}/grammar/future-tense`} target="_blank" rel="noopener noreferrer">Future tense with رح</a></h3>
          <p>The same verbs with رح. Then try the Future tense scenario, where you plan tomorrow with Hala.</p>
        </li>
      </ul>
    </section>

    <section className="grammar-section" aria-labelledby="day-one">
      <h2 id="day-one">Speak from day one</h2>
      <p>Don&rsquo;t wait until you feel ready. Say every new phrase out loud the day you learn it, and use it in a conversation within the week. Your first conversations will be short and full of English, and that&rsquo;s fine.</p>
      <p>If you don&rsquo;t have anyone to talk to yet, Sahara gives you a patient partner for that. Pick an A1 scenario like Coffee, please or Market run, answer out loud, and ask for help in English when you need it. There&rsquo;s more on building a habit in our guide to <Link className="grammar-link" href="/arabic-conversation-practice">daily Arabic conversation practice</Link>.</p>
      <StartCta />
    </section>

    <section className="grammar-section" aria-labelledby="how-long">
      <h2 id="how-long">How long it takes</h2>
      <p>It depends on you, and an exact number would be a guess. The biggest factors are how much time you spend speaking (not just studying), whether you already know some Arabic or another Semitic language, and what &ldquo;speaking&rdquo; means to you.</p>
      <p>A realistic aim for the end of the six weeks is to greet people, order, ask prices and talk a little about your day in simple sentences. Getting comfortable in longer conversations is a matter of months of regular practice after that, and following fast native speech between themselves takes longer still.</p>
    </section>

    <FaqSection faqs={faqs} />
  </LandingShell>;
}
