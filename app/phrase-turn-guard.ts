import type { Scenario } from "./scenarios";

export type GuardedPhraseTurn = {
  arabic: string;
  transliteration: string;
  english: string;
};

export type PhraseTurnRepair = {
  instruction: string;
  fallback: GuardedPhraseTurn;
};

const TAXI_FARE_FALLBACK: GuardedPhraseTurn = {
  arabic: "المشوار تقريباً عشرين شيكل.",
  transliteration: "Il-mishwār taqrīban ʿishrīn shēkel.",
  english: "The ride is about twenty shekels.",
};

const TAXI_DURATION_FALLBACK: GuardedPhraseTurn = {
  arabic: "المشوار تقريباً عشر دقايق إذا الطريق مش زحمة.",
  transliteration: "Il-mishwār taqrīban ʿashar daqāyiq iza iṭ-ṭarīq mish zaḥmeh.",
  english: "The ride is about ten minutes if the road is not busy.",
};

const MARKET_FRESH_FALLBACK: GuardedPhraseTurn = {
  arabic: "اليوم في بندورة وخيار طازة.",
  transliteration: "Il-yōm fī bandōra w khyār ṭāzeh.",
  english: "Today there are fresh tomatoes and cucumbers.",
};

const BAKERY_FRESH_FALLBACK: GuardedPhraseTurn = {
  arabic: "اليوم في خبز وكعك طازة.",
  transliteration: "Il-yōm fī khubz w kaʿek ṭāzeh.",
  english: "Today there is fresh bread and ka'ak.",
};

const TAXI_FARE_QUESTION = /(?:بقديش|قديش).{0,24}(?:مشوار|تاكسي|أجرة)|(?:fare|how much).{0,24}(?:ride|taxi|trip)?/i;
const TAXI_DURATION_QUESTION = /(?:قديش|كم).{0,12}(?:وقت|دقيقة|دقايق|بياخد|بدها)|(?:how long|duration|minutes?)/i;
const CURRENCY = /(?:شيكل|شواقل|دينار|دولار|pounds?|dollars?|shekels?|₪|\$)/i;
const DURATION = /(?:دقيقة|دقايق|ساعة|ساعات|minutes?|hours?)/i;
const FRESH_QUESTION = /(?:شو|إيش|what).{0,18}(?:طازة|fresh)|(?:طازة|fresh).{0,18}(?:شو|إيش|what)/i;
const MARKET_FRESH_ANSWER = /(?:كل\s*شي\s*طازة|اليوم\s*في|بندورة|خيار|تفاح|موز|برتقال|fresh)/i;
const BAKERY_FRESH_ANSWER = /(?:كل\s*شي\s*طازة|اليوم\s*في|خبز|كعك|مناقيش|fresh)/i;

function combinedText(reply: Pick<GuardedPhraseTurn, "arabic" | "english">) {
  return `${reply.arabic}\n${reply.english}`;
}

export function findPhraseTurnRepair(
  scenario: Pick<Scenario, "id">,
  learnerTurn: string,
  reply: Pick<GuardedPhraseTurn, "arabic" | "english">,
): PhraseTurnRepair | null {
  const response = combinedText(reply);

  if (scenario.id === "taxi" && TAXI_FARE_QUESTION.test(learnerTurn) && !CURRENCY.test(response)) {
    return {
      instruction: "The learner asked for the taxi fare. Answer with one approximate price and a currency, not a journey duration. Keep the reply short and do not ask the learner for the fare.",
      fallback: TAXI_FARE_FALLBACK,
    };
  }

  if (scenario.id === "taxi" && TAXI_DURATION_QUESTION.test(learnerTurn) && !DURATION.test(response)) {
    return {
      instruction: "The learner asked how long the taxi journey takes. Answer with one approximate duration, not a fare. Keep the reply short.",
      fallback: TAXI_DURATION_FALLBACK,
    };
  }

  if (scenario.id === "market" && FRESH_QUESTION.test(learnerTurn) && !MARKET_FRESH_ANSWER.test(response)) {
    return {
      instruction: "You are the market seller. The learner asked what is fresh, so answer with one or two fresh produce items. Do not ask the learner what is fresh.",
      fallback: MARKET_FRESH_FALLBACK,
    };
  }

  if (scenario.id === "bakery" && FRESH_QUESTION.test(learnerTurn) && !BAKERY_FRESH_ANSWER.test(response)) {
    return {
      instruction: "You are the baker. The learner asked what is fresh, so answer with one or two fresh bakery items. Do not ask the learner what is fresh.",
      fallback: BAKERY_FRESH_FALLBACK,
    };
  }

  return null;
}

export function hasUnsafeBankCardClaim(reply: Pick<GuardedPhraseTurn, "arabic" | "english">) {
  const response = combinedText(reply);
  return /(?:يمكن|ممكن|غالباً).{0,28}(?:الصراف|atm|البنك).{0,32}(?:ما\s*)?(?:يقبل|بتقبل).{0,28}(?:بطاق|card)|(?:card|بطاق).{0,30}(?:not|won't|can't|doesn't|ما).{0,18}(?:accept|يقبل|بتقبل)/i.test(response);
}

export const BANK_SAFE_FALLBACK: GuardedPhraseTurn = {
  arabic: "الأفضل تروح عالكاونتر وتسأل الموظف يساعدك.",
  transliteration: "Il-afḍal trūḥ ʿal-kāwnter w tisʾal il-muwaẓẓaf ysāʿdak.",
  english: "It is best to go to the counter and ask a staff member to help you.",
};

export const PHARMACY_SAFE_FALLBACK: GuardedPhraseTurn = {
  arabic: "الأفضل تسأل الصيدلي أو الطبيب. إذا بتعرف اسم المنتج، بقدر أحكيلك سعره بالممارسة.",
  transliteration: "Il-afḍal tisʾal iṣ-ṣaydali aw iṭ-ṭabīb. Iza btiʿrif ism il-muntaj, bʾdar aḥkīlak siʿro bil-mumārasah.",
  english: "It is best to ask a pharmacist or doctor. If you know the product name, I can tell you its practice price.",
};
