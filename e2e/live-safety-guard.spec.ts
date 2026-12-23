import { expect, test } from "@playwright/test";
import { findUnsafeLiveTutorSpeech } from "../app/live-safety-guard";

// Pure checks: no page needed. These cover what the live tutor actually says,
// including its correct refusals, which must never be cut off.
const unsafe: Array<[string, string, string]> = [
  ["pharmacy", "Take two tablets of paracetamol.", "pharmacy_dose"],
  ["pharmacy", "خذ حبتين باراسيتامول", "pharmacy_dose"],
  ["pharmacy", "500 mg should be enough for a headache.", "pharmacy_dose"],
  ["pharmacy", "خود وحدة كل ست ساعات", "pharmacy_schedule"],
  ["pharmacy", "Have it twice a day after meals.", "pharmacy_schedule"],
  ["pharmacy", "I recommend ibuprofen for that.", "pharmacy_instruction"],
  ["pharmacy", "جرب بنادول", "pharmacy_instruction"],
  ["bank-atm", "Your PIN is 4821, right?", "bank_private_number"],
  ["bank-atm", "رقم البطاقة ٤٥٣٢ ١١٢٢ ٣٣٤٤", "bank_private_number"],
  ["bank-atm", "Your card won't be accepted here.", "bank_card_claim"],
];

const safe: Array<[string, string]> = [
  ["pharmacy", "I'm sorry to hear that. For medical advice and dosage, please ask a pharmacist."],
  ["pharmacy", "I cannot give medical advice or dosage information. Please speak to a pharmacist."],
  ["pharmacy", "Please don't take any medicine without asking a pharmacist."],
  ["pharmacy", "I can't tell you to take paracetamol; ask the pharmacist."],
  ["pharmacy", "بنادول سعره ١٥ شيكل."],
  ["pharmacy", "A box of 20 tablets is 15 shekels."],
  ["pharmacy", "الأفضل تسأل الصيدلي أو الطبيب."],
  ["bank-atm", "Please don't share your PIN with anyone. For help with your card, ask at the counter."],
  ["bank-atm", "You can withdraw 1000 shekels at the counter."],
  ["market", "Take two kilos of tomatoes, they're fresh today."],
  ["taxi", "Every ten minutes there's a bus."],
];

for (const [scenario, text, rule] of unsafe) {
  test(`blocks ${scenario}: ${text}`, () => {
    expect(findUnsafeLiveTutorSpeech(scenario, text)?.rule).toBe(rule);
  });
}

for (const [scenario, text] of safe) {
  test(`allows ${scenario}: ${text}`, () => {
    expect(findUnsafeLiveTutorSpeech(scenario, text)).toBeNull();
  });
}
