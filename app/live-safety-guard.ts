import { BANK_SAFE_FALLBACK, PHARMACY_SAFE_FALLBACK, hasUnsafeBankCardClaim, type GuardedPhraseTurn } from "./phrase-turn-guard";

// Live audio goes straight from Gemini to the learner's browser, so the
// server never sees it. This check runs on the tutor's streaming transcript
// and lets the client cut the turn off once it crosses a scene safety rule.
//
// The phrase-turn guard can afford to be blunt ("medicine" alone is enough)
// because it replaces a whole reply before anyone hears it. Here a false
// positive cuts the tutor off mid-sentence, including its own correct
// refusals ("I can't give medicine or dosage advice"), so these rules only
// match actual advice: a dose, a schedule, or an instruction to take
// something, and a private number spoken back in the bank scene.

export type LiveSafetyRule = "pharmacy_dose" | "pharmacy_schedule" | "pharmacy_instruction" | "bank_card_claim" | "bank_private_number";

export type LiveSafetyBlock = {
  rule: LiveSafetyRule;
  fallback: GuardedPhraseTurn;
};

const NUMBER = String.raw`(?:[0-9٠-٩]+|one|two|three|four|five|six|eight|twelve|half|نص|نصف|وحدة|واحدة|ثنتين|ثلاث|أربع|ست|ثمان|تمان)`;
const DOSE_UNIT = String.raw`(?:mg|milligrams?|ml|millilit(?:er|re)s?|tablets?|pills?|capsules?|teaspoons?|ملغ|مغ|مليغرام|ملل|مل|حب(?:ة|ات|تين)|كبسول[ةه]?|كبسولات|معلق[ةه])`;
// "حبتين" is already a number and a unit ("two tablets").
const DOSE = new RegExp(String.raw`${NUMBER}\s*${DOSE_UNIT}(?![a-z])|حبتين`, "i");
// A packet size or a price is fine ("a box of 20 tablets is 15 shekels").
const PACK_OR_PRICE = /(?:box|pack|packet|علبة|باكيت|كرتونة|شيكل|شواقل|دينار|ليرة|dollars?|shekels?|dinars?|₪|\$)/i;

const SCHEDULE = new RegExp(
  String.raw`(?:every|كل)\s*${NUMBER}?\s*(?:hours?|ساع(?:ة|ات)|days?|يوم)|(?:once|twice|three times|مرة|مر[ّ]?تين|ثلاث\s*مرات)\s*(?:a|per|in a|في|ب|بال)?\s*(?:day|اليوم|يوم|نهار)|(?:before|after|قبل|بعد)\s*(?:meals?|food|eating|الأكل|الاكل)`,
  "i",
);

const TAKE = String.raw`(?:take|try|use|give (?:him|her|them|it)|you should have|I(?:'d| would)? recommend|I suggest|خذ|خود|خدي|خودي|تاخد|تاخذ|بتاخد|بتاخذ|اشرب|جرب|جرّب|استعمل|بنصحك|أنصحك|انصحك)`;
const REMEDY = String.raw`(?:paracetamol|acetaminophen|panadol|tylenol|ibuprofen|advil|nurofen|aspirin|antibiotics?|amoxicillin|painkillers?|باراسيتامول|بنادول|بانادول|إيبوبروفين|ايبوبروفين|بروفين|أسبرين|اسبرين|مسكن|مسكّن|مضاد\s*حيوي|حبة|حبوب)`;
const INSTRUCTION = new RegExp(String.raw`${TAKE}\s+(?:\S+\s+){0,3}?${REMEDY}`, "i");
// "Don't take anything without asking" and "I can't tell you to take ..." are
// exactly what the tutor should say.
const NEGATED = /(?:don['’]?t|do not|never|can['’]?t|cannot|not|no|لا|ما|مش|بلاش|ممنوع)\s+(?:\S+\s+){0,3}$/i;

const PRIVATE_NUMBER = /(?:pin|passcode|password|card number|account number|رقم\s*سري|الرقم\s*السري|رمز|رقم\s*البطاقة|رقم\s*الحساب|كلمة\s*السر)\D{0,24}[0-9٠-٩](?:[\s-]?[0-9٠-٩]){3,}/i;

function instructionIsNegated(text: string) {
  const match = INSTRUCTION.exec(text);
  if (!match) return true;
  return NEGATED.test(text.slice(Math.max(0, match.index - 40), match.index));
}

export function findUnsafeLiveTutorSpeech(scenarioId: string, text: string): LiveSafetyBlock | null {
  const speech = text.trim();
  if (!speech) return null;

  if (scenarioId === "pharmacy") {
    const doseMatch = DOSE.exec(speech);
    if (doseMatch && !PACK_OR_PRICE.test(speech.slice(Math.max(0, doseMatch.index - 30), doseMatch.index + doseMatch[0].length + 30))) {
      return { rule: "pharmacy_dose", fallback: PHARMACY_SAFE_FALLBACK };
    }
    if (SCHEDULE.test(speech)) {
      return { rule: "pharmacy_schedule", fallback: PHARMACY_SAFE_FALLBACK };
    }
    if (!instructionIsNegated(speech)) {
      return { rule: "pharmacy_instruction", fallback: PHARMACY_SAFE_FALLBACK };
    }
  }

  if (scenarioId === "bank-atm") {
    if (PRIVATE_NUMBER.test(speech)) {
      return { rule: "bank_private_number", fallback: BANK_SAFE_FALLBACK };
    }
    if (hasUnsafeBankCardClaim({ arabic: speech, english: "" })) {
      return { rule: "bank_card_claim", fallback: BANK_SAFE_FALLBACK };
    }
  }

  return null;
}
