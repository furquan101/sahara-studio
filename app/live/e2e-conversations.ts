export type E2ETutorReply = {
  arabic: string;
  english: string;
};

// These are deliberately used only by `?e2e=1` on localhost. They let the UI
// test a complete, alternating conversation without calling either voice
// provider or pretending to evaluate a provider's language quality.
const E2E_TUTOR_REPLIES: Record<string, E2ETutorReply[]> = {
  market: [
    { arabic: "اليوم في بندورة وخيار طازة. شو بدك؟", english: "We have fresh tomatoes and cucumbers today. What would you like?" },
    { arabic: "تكرم. بدك خيار كمان؟", english: "Of course. Would you like cucumbers as well?" },
    { arabic: "أكيد. بدك تفاح اليوم؟", english: "Sure. Would you like apples today?" },
    { arabic: "الكيلو بخمسة شيكل. بدك شي تاني؟", english: "A kilo is five shekels. Would you like anything else?" },
  ],
  family: [
    { arabic: "الحمد لله، الكل منيح. وإنت كيفك؟", english: "Thank God, everyone is well. And how are you?" },
    { arabic: "الله يعينك. شو أكتر إشي تعبك؟", english: "Hope it gets easier. What tired you out the most?" },
    { arabic: "حلو، القعدة مع الأهل بتريح. شو عملتوا سوا؟", english: "Nice, spending time with family is relaxing. What did you do together?" },
    { arabic: "فكرة حلوة. خلّينا نرتّبها قريب.", english: "That sounds lovely. Let's arrange it soon." },
  ],
  taxi: [
    { arabic: "تفضل. بدك نطلع هلّق؟", english: "Of course. Shall we set off now?" },
    { arabic: "تقريباً عشر دقايق إذا الطريق مش زحمة.", english: "About ten minutes if the road is not busy." },
    { arabic: "المشوار تقريباً عشرين شيكل.", english: "The ride is about twenty shekels." },
    { arabic: "تكرم. وصلنا، يعطيك العافية.", english: "Of course. We have arrived — thank you." },
  ],
};

const FALLBACK_REPLY: E2ETutorReply = {
  arabic: "تمام. شو بدك تحكي كمان؟",
  english: "Great. What else would you like to say?",
};

export function getE2ETutorReply(scenarioId: string, turnIndex: number): E2ETutorReply {
  const replies = E2E_TUTOR_REPLIES[scenarioId];
  return replies?.[turnIndex % replies.length] ?? FALLBACK_REPLY;
}
