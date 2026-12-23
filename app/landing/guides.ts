// The speaking guides, kept free of imports so the client home page can link them
// without pulling in LandingShell's dependencies (grammar lesson data, plans).
export const GUIDES = [
  { href: "/ai-arabic-tutor", label: "AI Arabic tutor" },
  { href: "/arabic-conversation-practice", label: "Arabic conversation practice" },
  { href: "/speak-levantine-arabic", label: "How to speak Levantine Arabic" },
] as const;
