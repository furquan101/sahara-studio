import { pageMetadata } from "../seo";
import type { Metadata } from "next";
import Link from "next/link";
import { WORKBOOK_URL } from "../landing/workbook";
import { FaqSection, LandingShell, Line, StartCta, type ArabicLine, type Faq } from "../landing/LandingShell";
import { scenarios } from "../scenarios";

export const metadata: Metadata = pageMetadata({
  title: "Arabic Conversation Practice in Levantine | Sahara",
  description: "Daily Arabic conversation practice in spoken Levantine: taxis, cafés, family catch-ups and more. Speak out loud, get gently corrected, then try again.",
  path: "/arabic-conversation-practice",
});

// Openings and most learner lines come from the scenario data in app/scenarios.ts.
const exchanges: { title: string; level: string; lines: ArabicLine[] }[] = [
  {
    title: "Taking a taxi",
    level: "A1",
    lines: [
      { who: "Driver", ar: "أهلا، لوين بدّك تروح؟", say: "Ahlan, la-wein biddak troo7?", en: "Hi, where would you like to go?" },
      { who: "You", ar: "بدي أروح عدوّار المنارة، لو سمحت.", say: "Biddi aroo7 3a dawwaar il-manaara, law sama7t.", en: "I’d like to go to Al-Manara Square, please." },
      { who: "You", ar: "بقديش المشوار؟", say: "B2addeish il-mishwaar?", en: "How much is the ride?" },
    ],
  },
  {
    title: "Coffee, please",
    level: "A1",
    lines: [
      { who: "Leen", ar: "أهلا! شو بتحب تشرب؟", say: "Ahlan! Shu bit7ibb tishrab?", en: "Hi! What would you like to drink?" },
      { who: "You", ar: "بدي قهوة سادة، لو سمحت.", say: "Biddi 2ahwe saade, law sama7t.", en: "I’d like a black coffee, please." },
      { who: "Leen", ar: "مع سكر ولا بدون؟", say: "Ma3 sukkar walla bidoon?", en: "With sugar or without?" },
    ],
  },
  {
    title: "Market run",
    level: "A1",
    lines: [
      { who: "Sami", ar: "أهلا وسهلا! شو بدّك اليوم؟", say: "Ahlan w sahlan! Shu biddak il-yoom?", en: "Welcome! What would you like today?" },
      { who: "You", ar: "بدي كيلو بندورة، لو سمحت.", say: "Biddi keelo bandoora, law sama7t.", en: "I’d like a kilo of tomatoes, please." },
      { who: "Sami", ar: "تفضّل. بدك إشي كمان؟", say: "Tfaddal. Biddak ishi kamaan?", en: "Here you go. Anything else?" },
    ],
  },
  {
    title: "Family catch-up",
    level: "B1",
    lines: [
      { who: "Dima", ar: "يا أهلا! كيفك؟ شو الأخبار معك؟", say: "Ya ahlan! Keefak? Shu il-akhbaar ma3ak?", en: "Hi! How are you? What’s new with you?" },
      { who: "You", ar: "الحمد لله، الكل منيح.", say: "Il-7amdillah, il-kull mnee7.", en: "Thank God, everyone is well." },
      { who: "You", ar: "زرت أهلي يوم الجمعة وقعدنا سوا.", say: "Zurt ahli yoom il-jum3a w 2a3adna sawa.", en: "I visited my family on Friday and we sat together." },
    ],
  },
];

const faqs: Faq[] = [
  {
    q: "How can I practise Arabic conversation on my own?",
    a: "You need something that talks back. Shadowing audio and reading dialogues help, but they don't make you answer under a little pressure. A voice tutor like Sahara asks you questions in spoken Levantine Arabic and waits for your reply, so you get the same practice as a real exchange without needing a partner.",
  },
  {
    q: "How much should I practise each day?",
    a: "About ten minutes is enough if you do it most days. Short, frequent practice keeps phrases fresh in a way a long weekly session doesn't, and one Sahara scenario fits into that time.",
  },
  {
    q: "Can I practise my own topic?",
    a: "Yes. As well as the ready-made scenarios, you can type a topic in a sentence or two and Sahara builds a conversation around it.",
  },
  {
    q: "Where do I learn the grammar?",
    a: "In the Arabic Workbook at arabicworkbook.ink. It has conjugation tables, exercises and audio for the present, past and future tenses. Sahara is where you use that grammar out loud.",
  },
];

export default function ArabicConversationPracticePage() {
  const beginnerCount = scenarios.filter((scenario) => scenario.level === "A1").length;
  return <LandingShell current="/arabic-conversation-practice">
    <header className="grammar-hero">
      <p className="grammar-kicker"><span lang="ar" dir="rtl">محادثة</span> · Conversation practice</p>
      <h1>Arabic conversation practice, every day, in spoken Levantine</h1>
      <p className="grammar-lead">Short spoken conversations in Palestinian and Jordanian Arabic, built around things you actually do: getting a taxi, ordering coffee, catching up with family. You speak, the tutor answers out loud, and you leave with a line or two you can use the same day.</p>
      <StartCta />
    </header>

    <section className="grammar-section" aria-labelledby="freeze">
      <h2 id="freeze">Why you freeze in real conversations</h2>
      <p>Most learners know more Arabic than they can say. Reading a phrase and producing it with someone waiting are different skills, and only the first gets much practice in books and apps. In a real exchange you have a second or two to find the word, the person speaks faster than the recording did, and you can&rsquo;t go back and check.</p>
      <p>There is also the dialect problem. If you studied Modern Standard Arabic, the taxi driver in Amman or Ramallah won&rsquo;t sound like your textbook, and you&rsquo;ll be translating in your head before you answer. The fix is a lot of short, low-stakes practice in the Arabic people really speak, until the common phrases come out without thinking.</p>
    </section>

    <section className="grammar-section" aria-labelledby="scenarios">
      <h2 id="scenarios">Everyday scenarios</h2>
      <p>Sahara has {scenarios.length} scenarios. Here is how a few of them start.</p>
      {exchanges.map((exchange) => <div className="landing-exchange" key={exchange.title}>
        <h3>{exchange.title} <small>{exchange.level}</small></h3>
        <ul className="landing-lines">
          {exchange.lines.map((line) => <Line key={line.ar} line={line} />)}
        </ul>
      </div>)}
      <p>The full list is on the <Link className="grammar-link" href="/ai-arabic-tutor#scenarios">AI Arabic tutor page</Link>.</p>
    </section>

    <section className="grammar-section" aria-labelledby="beginners">
      <h2 id="beginners">Conversation practice for beginners</h2>
      <p>You don&rsquo;t need to be conversational before you start. {beginnerCount} of the scenarios are at A1, the first level, and at that level the tutor speaks a little slower, uses common words and asks one simple question at a time.</p>
      <p>You can answer in a mix of Arabic and English, which is how most beginners actually talk. When you&rsquo;re stuck, ask in English and the tutor gives you the Arabic to say. Translations and suggested replies are on screen if you need them.</p>
      <p>It helps to know a handful of phrases first. The <a className="grammar-link" href={`${WORKBOOK_URL}/learn/levantine-arabic-phrases`} target="_blank" rel="noopener noreferrer">Levantine Arabic phrases</a> page in the Arabic Workbook is a good place to start, and its <a className="grammar-link" href={`${WORKBOOK_URL}/grammar/present-tense`} target="_blank" rel="noopener noreferrer">present tense tables</a> cover the verbs you&rsquo;ll use most.</p>
    </section>

    <section className="grammar-section" aria-labelledby="compare">
      <h2 id="compare">AI partner vs language exchange vs tutor</h2>
      <p>Each one is good at something different, and they work well together.</p>
      <div className="grammar-table-scroll">
        <table className="grammar-table landing-compare">
          <thead><tr><th scope="col"></th><th scope="col">Sahara (AI partner)</th><th scope="col">Language exchange</th><th scope="col">Human tutor</th></tr></thead>
          <tbody>
            <tr><th scope="row">Cost</th><td>Free, with 10 voice minutes a month</td><td>Usually free; you give the same time back in your language</td><td>Paid per lesson; rates vary a lot</td></tr>
            <tr><th scope="row">Availability</th><td>Whenever you have a few minutes</td><td>When you and your partner are both free</td><td>Booked lessons</td></tr>
            <tr><th scope="row">Dialect</th><td>Palestinian Arabic, with Jordanian wording in two scenes</td><td>Whatever your partner speaks</td><td>You can choose a Levantine tutor</td></tr>
            <tr><th scope="row">Feedback</th><td>Gentle corrections as you talk, plus a recap at the end</td><td>Depends on the partner; most aren&rsquo;t trained teachers</td><td>The most detailed: explains why, and plans lessons around you</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section className="grammar-section" aria-labelledby="routine">
      <h2 id="routine">A 10-minute daily routine</h2>
      <ol className="grammar-rules landing-steps">
        <li>
          <h3>Minute 1: pick one scenario</h3>
          <p>Read its goal and glance at the useful phrases. Repeat a scenario you did yesterday if it felt hard.</p>
        </li>
        <li>
          <h3>Minutes 2 to 8: have the conversation</h3>
          <p>Speak out loud, even when you&rsquo;re unsure. If you get something wrong, the tutor shows you a natural way to say it and you try again.</p>
        </li>
        <li>
          <h3>Minutes 9 and 10: read the recap</h3>
          <p>Say the suggested line to try again a few times, then use it once today, even if only to yourself.</p>
        </li>
      </ol>
      <StartCta />
    </section>

    <FaqSection faqs={faqs} />
  </LandingShell>;
}
