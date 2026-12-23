import type { Scenario } from "./scenarios";

export const CUSTOM_PRACTICE_ID = "custom-practice";
export const MAX_CUSTOM_PRACTICE_PROMPT_LENGTH = 280;

export function normalizeCustomPracticePrompt(value: unknown) {
  if (typeof value !== "string") return null;
  const prompt = value.replace(/\s+/g, " ").trim();
  if (!prompt || prompt.length > MAX_CUSTOM_PRACTICE_PROMPT_LENGTH) return null;
  return prompt;
}

export function createCustomPracticeScenario(value: unknown): Scenario | null {
  const prompt = normalizeCustomPracticePrompt(value);
  if (!prompt) return null;

  return {
    id: CUSTOM_PRACTICE_ID,
    title: "Your conversation",
    arabic: "محادثة على ذوقك",
    transliteration: "Muḥādatha ʿa dhōʾak",
    subtitle: prompt,
    duration: "Open-ended",
    level: "A1",
    category: "Everyday life",
    tone: "warm, adaptable and encouraging",
    image: "/images/coffee-barista-tutor.jpg",
    tutorRole: "Sahra",
    tutorVoice: "Kore",
    tutorVoiceProfile: "female",
    ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Gentle neighbourhood ambience", volume: 0.018 },
    voiceBrief: "Follow the learner's chosen topic naturally. Keep the conversation practical, friendly and suitable for a beginner, introducing one useful Palestinian Arabic phrase at a time.",
    customPrompt: prompt,
    opening: { arabic: "أهلا! شو حابب نحكي اليوم؟", transliteration: "Ahlan! Shu ḥābib niḥki il-yōm?", english: "Hi! What would you like to talk about today?" },
    guideIntro: "A conversation made from your idea.",
    mission: "Practise the conversation topic you chose.",
    discussionPoints: ["Start with a warm hello.", `Talk about: ${prompt}`, "Ask or answer one simple follow-up.", "Finish the conversation warmly."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "أهلا، كيفك؟", transliteration: "Ahlan, kēfak?", english: "Hi, how are you?" },
      { arabic: "بدي أحكي عن هالموضوع.", transliteration: "Biddi aḥki ʿan hal-mawḍūʿ.", english: "I’d like to talk about this topic." },
      { arabic: "ممكن تساعدني؟", transliteration: "Mumkin tsāʿidni?", english: "Can you help me?" },
      { arabic: "شكراً، انبسطت بالحكي.", transliteration: "Shukran, inbasaṭt bil-ḥaki.", english: "Thanks, I enjoyed the chat." },
      { arabic: "شو رأيك؟", transliteration: "Shu raʾyak?", english: "What do you think?" },
      { arabic: "ممكن تحكيها شوي شوي؟", transliteration: "Mumkin tiḥkīha shway shway?", english: "Can you say it slowly?" },
      { arabic: "أنا لسه بتعلّم.", transliteration: "Ana lissa btaʿallam.", english: "I’m still learning." },
      { arabic: "يلا، بنحكي قريب.", transliteration: "Yalla, bnḥki qarīb.", english: "Alright, we’ll talk soon." },
    ],
  };
}
