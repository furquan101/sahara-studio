export type PracticeLevel = "A1" | "A2" | "B1";
export type ScenarioCategory = "Food & shopping" | "Travel & transport" | "Friends & family" | "Everyday life";
export type SimulationDetail = "availability" | "duration" | "itinerary" | "platform" | "price" | "schedule" | "size" | "stock";

export type ScenarioAmbience = {
  src: string;
  label: string;
  volume: number;
};

export type ScenarioPhrase = {
  arabic: string;
  transliteration: string;
  english: string;
};

export type Scenario = {
  id: string;
  title: string;
  arabic: string;
  transliteration: string;
  subtitle: string;
  duration: string;
  level: PracticeLevel;
  category: ScenarioCategory;
  tone: string;
  image: string;
  thumbnail?: string;
  previewVideo?: string;
  previewPosition?: string;
  tutorPortrait?: string;
  avatarVideo?: string;
  tutorRole: string;
  tutorVoice: "Puck" | "Kore";
  tutorVoiceProfile: "male" | "female";
  speechLocale?: "Palestinian" | "Jordanian";
  ambience: ScenarioAmbience;
  voiceBrief: string;
  customPrompt?: string;
  opening: { arabic: string; transliteration: string; english: string };
  format?: "tense";
  tense?: "Past" | "Present" | "Future";
  guideIntro: string;
  mission: string;
  discussionPoints: string[];
  phraseGroups: number[][];
  phrases: ScenarioPhrase[];
};

// These are practice-world details: a tutor may create a plausible answer
// only after the learner asks about one of the allowed categories. They are
// not claims about live prices, timetables or real-world availability.
const simulationDetailsByScenarioId: Partial<Record<string, SimulationDetail[]>> = {
  market: ["price", "stock"],
  shawarma: ["availability", "price"],
  "restaurant-table": ["availability", "price"],
  "lunch-with-a-colleague": ["availability", "price", "schedule"],
  ticket: ["platform", "price", "schedule"],
  taxi: ["duration", "price"],
  "hotel-check-in": ["availability"],
  "prayer-time": ["schedule"],
  cafe: ["availability", "price"],
  pharmacy: ["price"],
  bakery: ["price", "stock"],
  "book-an-appointment": ["availability", "schedule"],
  "clothes-shop": ["price", "size", "stock"],
  "phone-shop": ["availability", "price"],
  "weekend-trip": ["itinerary", "schedule"],
};

export function getScenarioSimulationDetails(scenario: Pick<Scenario, "id">): SimulationDetail[] {
  return simulationDetailsByScenarioId[scenario.id] ?? [];
}

const scenarioDefinitions: Scenario[] = [
  {
    id: "market", title: "Market run", arabic: "عَالسوق", transliteration: "ʿA-s-sūq", subtitle: "Pick up fruit, check the price, maybe add a little extra.", duration: "8 min", level: "A1", category: "Food & shopping", tone: "warm, lively market stall", image: "https://images.unsplash.com/photo-1533900298318-6b8da08a523e?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/market-run-preview.mp4", tutorPortrait: "/images/market-seller-tutor.jpg", tutorRole: "Sami", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/market-place-jerusalem.mp3", label: "Jerusalem market ambience", volume: 0.035 },
    voiceBrief: "Sound like a friendly Ramallah fruit seller on a busy morning. Be warm and lightly energetic, but ask for one item at a time. Offer a simple choice only after the learner has completed the current request. Keep the exchange focused on produce, quantities, price and a natural goodbye.",
    opening: { arabic: "أهلا وسهلا! شو بدّك اليوم؟", transliteration: "Ahlan w sahlan! Shu biddak il-yōm?", english: "Welcome! What would you like today?" }, guideIntro: "You’re at Sami’s stall, picking up a few things for lunch.", mission: "Buy tomatoes, cucumbers and fruit for lunch.", discussionPoints: ["Say hello and ask what is fresh.", "Ask for tomatoes and cucumbers.", "Check the price of the fruit.", "Wrap up with a warm thank you."],
    phraseGroups: [[0, 5], [1, 2], [3, 6], [4, 7]],
    phrases: [
      { arabic: "شو في طازة اليوم؟", transliteration: "Shu fī ṭāzeh il-yōm?", english: "What is fresh today?" },
      { arabic: "بدي كيلو بندورة، الله يسعدك.", transliteration: "Biddi kīlo bandōra, Allāh yisʿadak.", english: "I’d like a kilo of tomatoes — thank you." },
      { arabic: "وكيلو خيار كمان.", transliteration: "W kīlo khyār kamān.", english: "And a kilo of cucumbers too." },
      { arabic: "بقديش هاد؟", transliteration: "B’addēsh hād?", english: "How much is this?" },
      { arabic: "يسلمو، شكراً.", transliteration: "Yislamo, shukran.", english: "Thanks so much." },
      { arabic: "صباح الخير، شو في طازة اليوم؟", transliteration: "Ṣabāḥ il-khēr, shu fī ṭāzeh il-yōm?", english: "Good morning — what is fresh today?" },
      { arabic: "بقديش كيلو التفاح؟", transliteration: "B’addēsh kīlo it-tuffāḥ?", english: "How much is a kilo of apples?" },
      { arabic: "يعطيك العافية، نهارك سعيد.", transliteration: "Yaʿṭīk il-ʿāfyeh, nahārak saʿīd.", english: "Thanks — have a lovely day." },
    ],
  },
  {
    id: "shawarma", title: "Shawarma, please", arabic: "بِدّي شاورما", transliteration: "Biddi shāwarma", subtitle: "Order a shawarma exactly how you like it.", duration: "8 min", level: "A1", category: "Food & shopping", tone: "friendly, brisk shawarma counter", image: "/images/shawarma-please-preview.jpg", previewVideo: "/videos/shawarma-please-preview.mp4", tutorPortrait: "/images/shawarma-chef-tutor.jpg", tutorRole: "Omar", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/ramallah-souq.mp3", label: "Ramallah souq ambience", volume: 0.03 },
    voiceBrief: "Sound like a friendly local shawarma chef during a modest rush. Keep the pace practical and give exactly one choice at a time: chicken or meat, toppings, then payment. Do not invent a long menu or turn the exchange into small talk before the order is complete.",
    opening: { arabic: "أهلا! بدّك شاورما دجاج ولا لحمة؟", transliteration: "Ahlan! Biddak shāwarma djāj walla laḥme?", english: "Hi! Would you like chicken or meat shawarma?" }, guideIntro: "You’re at Omar’s shawarma counter, getting your order just how you like it.", mission: "Order a chicken shawarma, choose toppings and pay.", discussionPoints: ["Order a chicken shawarma.", "Say which toppings you do or do not want.", "Check the price.", "Thank the chef and finish the order."],
    phraseGroups: [[0, 5], [1, 2], [3, 6], [4, 7]],
    phrases: [
      { arabic: "بدي شاورما دجاج، لو سمحت.", transliteration: "Biddi shāwarma djāj, law samaḥt.", english: "I’d like a chicken shawarma, please." },
      { arabic: "مع كل شي، بس بدون بصل.", transliteration: "Maʿ kill shī, bass bidūn baṣal.", english: "With everything, but no onions." },
      { arabic: "بدي بدون مخلّل.", transliteration: "Biddi bidūn mkhallal.", english: "I’d like it without pickles." },
      { arabic: "بقديش الحساب؟", transliteration: "B’addēsh il-ḥisāb?", english: "How much is it?" },
      { arabic: "يسلمو، يعطيك العافية.", transliteration: "Yislamo, yaʿṭīk il-ʿāfyeh.", english: "Thanks — much appreciated." },
      { arabic: "بدّي شاورما دجاج عادي، لو سمحت.", transliteration: "Biddi shāwarma djāj ʿādī, law samaḥt.", english: "I’d like a regular chicken shawarma, please." },
      { arabic: "بقديش الشاورما؟", transliteration: "B’addēsh ish-shāwarma?", english: "How much is the shawarma?" },
      { arabic: "تسلم إيديك، شكراً.", transliteration: "Tislam īdēk, shukran.", english: "Thank you — it looks great." },
    ],
  },
  {
    id: "restaurant-table", title: "At the restaurant", arabic: "عَالمطعم", transliteration: "ʿA-l-maṭʿam", subtitle: "Ask for a table, look at the menu and order your food.", duration: "9 min", level: "A1", category: "Food & shopping", tone: "welcoming neighbourhood restaurant host", image: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/restaurant-table-preview.mp4", tutorRole: "Salma", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah restaurant ambience", volume: 0.02 },
    voiceBrief: "Sound like a welcoming restaurant host and server in Ramallah. Keep the A1 exchange in a clear order: arrive and ask for a table, ask for the menu, order one meal and one drink, then confirm the order. Use one practical question at a time and keep the food choices familiar and short.",
    opening: { arabic: "أهلا وسهلا! كم شخص؟", transliteration: "Ahlan w sahlan! Kam shakhs?", english: "Welcome! How many people?" }, guideIntro: "You’ve arrived at a neighbourhood restaurant: first get a table, then choose and order from the menu.", mission: "Get a table, ask for the menu, order a meal and pay by card.", discussionPoints: ["Ask for a table for two.", "Ask for the menu.", "Order a meal and say if it is tasty.", "Pay by card and say thanks."],
    phraseGroups: [[0, 4], [1, 5], [2, 6, 8, 9], [3, 7, 10]],
    phrases: [
      { arabic: "لو سمحت، في طاولة لشخصين؟", transliteration: "Law samaḥt, fī ṭāwle la-shakhṣēn?", english: "Excuse me, is there a table for two?" },
      { arabic: "ممكن المنيو، لو سمحت؟", transliteration: "Mumkin il-menu, law samaḥt?", english: "Could we have the menu, please?" },
      { arabic: "بدي مسخّن وعصير ليمون، لو سمحت.", transliteration: "Biddi musakhan w ʿaṣīr laymūn, law samaḥt.", english: "I’d like musakhan and a lemonade, please." },
      { arabic: "وبدي مي كمان.", transliteration: "W biddi mayy kamān.", english: "And I’d like water too." },
      { arabic: "ممكن طاولة لشخصين؟", transliteration: "Mumkin ṭāwle la-shakhṣēn?", english: "Could we have a table for two?" },
      { arabic: "ممكن أشوف المنيو؟", transliteration: "Mumkin ashūf il-menu?", english: "Can I see the menu?" },
      { arabic: "بدي كفتة مع رز، لو سمحت.", transliteration: "Biddi kofta maʿ ruz, law samaḥt.", english: "I’d like kofta with rice, please." },
      { arabic: "هيك تمام، شكراً.", transliteration: "Hēk tamām, shukran.", english: "That’s all, thank you." },
      { arabic: "بدي أطلب، لو سمحت.", transliteration: "Biddi aṭlub, law samaḥt.", english: "I’d like to order, please." },
      { arabic: "الأكل لذيذ.", transliteration: "Il-akil ladhīdh.", english: "The food is delicious." },
      { arabic: "بدي أدفع بالكرت، لو سمحت.", transliteration: "Biddi adfaʿ bil-kart, law samaḥt.", english: "I’d like to pay by card, please." },
    ],
  },
  {
    id: "lunch-with-a-colleague", title: "Lunch with a colleague", arabic: "غدا مع زميل", transliteration: "Ghada maʿ zamīl", subtitle: "Pick a spot, order lunch and keep the chat easy.", duration: "9 min", level: "A2", category: "Food & shopping", tone: "friendly office lunch break", image: "/images/lunch-with-a-colleague-preview.jpg", previewVideo: "/videos/lunch-with-a-colleague-preview.mp4", tutorRole: "Mariam", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah lunch café ambience", volume: 0.022 },
    voiceBrief: "Sound like a friendly colleague taking a lunch break near the office. Keep the A2 exchange light and practical: suggest lunch, choose food and drink, check the order, then make a simple plan to get back to work. Use one natural follow-up at a time.",
    opening: { arabic: "شو رأيك نطلع نتغدّى؟", transliteration: "Shu raʾyak niṭlaʿ ntghadda?", english: "What do you think about going out for lunch?" }, guideIntro: "You and Mariam are taking a quick lunch break near the office.", mission: "Suggest lunch, place an order and make a plan for after you eat.", discussionPoints: ["Suggest going out for lunch.", "Choose food and a drink.", "Check what your colleague wants.", "Split the bill and head back to work."],
    phraseGroups: [[0, 6], [1, 2], [3, 7], [4, 5]],
    phrases: [
      { arabic: "شو رأيك نطلع نتغدّى؟", transliteration: "Shu raʾyak niṭlaʿ ntghadda?", english: "What do you think about going out for lunch?" },
      { arabic: "بدي شاورما دجاج وعصير، لو سمحت.", transliteration: "Biddi shāwarma djāj w ʿaṣīr, law samaḥt.", english: "I’d like a chicken shawarma and juice, please." },
      { arabic: "أنا بدي أكل خفيف اليوم.", transliteration: "Ana biddi ākol khafīf il-yōm.", english: "I’d like something light today." },
      { arabic: "بدك تطلب إشي كمان؟", transliteration: "Biddak ṭuṭlub ishi kamān?", english: "Do you want to order anything else?" },
      { arabic: "بنقسم الحساب؟", transliteration: "Bnʾassim il-ḥisāb?", english: "Shall we split the bill?" },
      { arabic: "يلا، نرجع عالشغل.", transliteration: "Yalla, nirjaʿ ʿash-shughul.", english: "Come on, let’s get back to work." },
      { arabic: "شو رأيك نطلب من هون؟", transliteration: "Shu raʾyak niṭlub min hōn?", english: "What do you think about ordering from here?" },
      { arabic: "تمام، الغدا عليّ اليوم.", transliteration: "Tamām, il-ghada ʿalayy il-yōm.", english: "Great, lunch is on me today." },
    ],
  },
  {
    id: "ticket", title: "Get a ticket", arabic: "بدي تذكرة", transliteration: "Biddi tadhkara", subtitle: "Check the time, find the platform and get going.", duration: "7 min", level: "A2", category: "Travel & transport", tone: "calm, helpful ticket counter", image: "https://images.unsplash.com/photo-1514565131-fce0801e5785?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/get-a-ticket-preview.mp4", tutorPortrait: "/images/ticket-clerk-tutor.jpg", tutorRole: "Rana", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/ramallah-bus-station.mp3", label: "Ramallah bus station ambience", volume: 0.03 },
    voiceBrief: "Sound like a calm, helpful station clerk. Help the learner complete a return-ticket task in order: departure time, ticket, platform, then last return. Use one follow-up question at a time and repeat a time or platform once when needed.",
    opening: { arabic: "أهلا، لوين بدّك تروح؟", transliteration: "Ahlan, la-wēn biddak trūḥ?", english: "Hi, where would you like to go?" }, guideIntro: "You’re at the station, sorting a return ticket before you head off.", mission: "Get a return ticket and make sure you are on time.", discussionPoints: ["Ask when the next bus leaves.", "Get a return ticket.", "Check the platform.", "Ask when the last bus returns."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "إيمتى الباص الجاي؟", transliteration: "Ēmta il-bāṣ il-jāy?", english: "When is the next bus?" },
      { arabic: "بدي تذكرة رايح جاي، لو سمحت.", transliteration: "Biddi tadhkara rāyiḥ jāy, law samaḥt.", english: "I’d like a return ticket, please." },
      { arabic: "من أي رصيف لازم أطلع؟", transliteration: "Min ay raṣīf lāzem aṭlaʿ?", english: "Which platform do I need to leave from?" },
      { arabic: "آخر باص بيرجع إمتى؟", transliteration: "Ākhir bāṣ birjaʿ ēmtā?", english: "When does the last bus come back?" },
      { arabic: "لو سمحت، إمتى الباص بطلع؟", transliteration: "Law samaḥt, ēmtā il-bāṣ biṭlaʿ?", english: "Excuse me, when does the bus leave?" },
      { arabic: "بدّي تذكرة رايح جاي، من فضلك.", transliteration: "Biddi tadhkara rāyiḥ jāy, min faḍlak.", english: "I need a return ticket, please." },
      { arabic: "الرصيف رقم كم؟", transliteration: "Ir-raṣīf raqam kam?", english: "What platform number is it?" },
      { arabic: "وآخر باص بالليل إمتى بيرجع؟", transliteration: "W ākhir bāṣ bil-lēl ēmtā birjaʿ?", english: "And when does the last bus return at night?" },
    ],
  },
  {
    id: "hotel-check-in", title: "Check in at a hotel", arabic: "بدي أعمل تشيك إن", transliteration: "Biddi aʿmel check-in", subtitle: "Confirm your reservation, check in and ask about your bag.", duration: "7 min", level: "A1", category: "Travel & transport", tone: "warm, organised hotel reception", image: "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/weekend-trip-preview.mp4", tutorRole: "Nadia", tutorVoice: "Kore", tutorVoiceProfile: "female", speechLocale: "Jordanian", ambience: { src: "/audio/ramallah-street.mp3", label: "quiet hotel lobby ambience", volume: 0.012 },
    voiceBrief: "Sound like a warm, organised hotel receptionist in Amman. Keep the A1 exchange practical: ask for the reservation, help the learner check in, confirm one simple luggage question, then close politely. This is a practice scene, so never present hotel availability as live information.",
    opening: { arabic: "أهلا وسهلا، عندك حجز؟", transliteration: "Ahlan w sahlan, ʿindak ḥajz?", english: "Welcome. Do you have a reservation?" }, guideIntro: "You’ve just arrived at your hotel and need to check in smoothly.", mission: "Confirm your reservation, check in and ask about your bag.", discussionPoints: ["Say that you have a reservation.", "Ask to check in.", "Ask about leaving your bag.", "Confirm and end politely."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "عندي حجز.", transliteration: "ʿIndi ḥajz.", english: "I have a reservation." },
      { arabic: "بدي أعمل تشيك إن، لو سمحت.", transliteration: "Biddi aʿmel check-in, law samaḥt.", english: "I’d like to check in, please." },
      { arabic: "تركت شنطتي هون.", transliteration: "Taraket shanṭti hōn.", english: "I left my bag here." },
      { arabic: "تمام، تسلمي. نهارك سعيد.", transliteration: "Tamām, tislami. Nahārik saʿīd.", english: "Perfect, thank you. Have a good day." },
      { arabic: "الحجز باسم أحمد.", transliteration: "Il-ḥajz bism Aḥmad.", english: "The reservation is under Ahmad’s name." },
      { arabic: "عادي أعمل تشيك إن هلّق؟", transliteration: "ʿĀdi aʿmel check-in hallaʾ?", english: "Is it okay to check in now?" },
      { arabic: "ممكن أخلي الشنطة هون؟", transliteration: "Mumkin akhalli ish-shanṭa hōn?", english: "Can I leave the bag here?" },
      { arabic: "تمام، شكراً كتير.", transliteration: "Tamām, shukran ktīr.", english: "Great, thank you very much." },
    ],
  },
  {
    id: "family", title: "Family catch-up", arabic: "كيفك؟", transliteration: "Kēfak?", subtitle: "A relaxed chat about life, plans and everyone at home.", duration: "12 min", level: "B1", category: "Friends & family", tone: "warm, unhurried family catch-up", image: "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/family-catch-up-preview.mp4", tutorRole: "Dima", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian neighbourhood ambience", volume: 0.022 },
    voiceBrief: "Sound like a close cousin catching up over coffee. Let the learner expand on their week instead of racing through a checklist. Encourage natural B1 connections such as بس، بعدين and عشان, and follow up on one interesting detail before changing the subject.",
    opening: { arabic: "يا أهلا! كيفك؟ شو الأخبار معك؟", transliteration: "Yā ahlan! Kēfak? Shu il-akhbār maʿak?", english: "Hi! How are you? What’s new with you?" }, guideIntro: "You’re catching up with Dima over coffee, sharing news from the week.", mission: "Catch up on the week, family news and weekend plans.", discussionPoints: ["Ask how everyone is.", "Share how your week has been.", "Talk about the weekend.", "Reply warmly to an invitation."],
    phraseGroups: [[0, 5], [1, 6], [2, 3], [4, 7]],
    phrases: [
      { arabic: "كيف الأهل؟", transliteration: "Kēf il-ahl?", english: "How is the family?" },
      { arabic: "والله الأسبوع كان ضغط شوي، بس منيح.", transliteration: "Wallāh il-usbūʿ kān ḍaghṭ shway, bass mnīḥ.", english: "Honestly, the week was a bit hectic, but good." },
      { arabic: "زرت أهلي يوم الجمعة وقعدنا سوا.", transliteration: "Zirt ahli yōm il-jumʿa w qaʿadna sawa.", english: "I visited my family on Friday and we sat together." },
      { arabic: "شو رأيك نطلع عالقهوة آخر الأسبوع؟", transliteration: "Shu raʾyak niṭlaʿ ʿal-ahwe ākhir il-usbūʿ?", english: "What do you think about going for coffee at the end of the week?" },
      { arabic: "إن شاء الله بنشوف بعض قريب.", transliteration: "In shāʾ Allāh bnshūf baʿḍ qarīb.", english: "Hopefully we’ll see each other soon." },
      { arabic: "الحمد لله، الكل منيح.", transliteration: "Il-ḥamdillāh, il-kill mnīḥ.", english: "Thank God, everyone is well." },
      { arabic: "الشغل كان كثير هالأسبوع، بس الأمور تمام.", transliteration: "Ish-shughul kān kthīr hal-usbūʿ, bass il-umūr tamām.", english: "Work was a lot this week, but everything is fine." },
      { arabic: "خلّينا نرتّبها قريب.", transliteration: "Khallēna nrattibha qarīb.", english: "Let’s arrange it soon." },
    ],
  },
  {
    id: "taxi", title: "Taking a taxi", arabic: "بِدّي تاكسي", transliteration: "Biddi tāksi", subtitle: "Tell the driver where you’re going, then check the fare.", duration: "7 min", level: "A1", category: "Travel & transport", tone: "calm, practical taxi ride", image: "https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/taking-a-taxi-preview.mp4", previewPosition: "22% 10%", tutorPortrait: "/images/taxi-driver-tutor.jpg", tutorRole: "Musa", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/ramallah-street.mp3", label: "Ramallah street ambience", volume: 0.025 },
    voiceBrief: "Sound like a calm, courteous taxi driver in Ramallah. Start with the destination. The learner asks about travel time or fare; answer naturally and briefly. Keep directions short and never introduce a detour, an unfamiliar landmark or a safety issue the learner did not raise.",
    opening: { arabic: "أهلا، لوين بدّك تروح؟", transliteration: "Ahlan, la-wēn biddak trūḥ?", english: "Hi, where would you like to go?" }, guideIntro: "You’re in Musa’s taxi, letting him know where you’re headed.", mission: "Tell the driver where you are going, ask about the journey and pay when you arrive.", discussionPoints: ["Say where you want to go.", "Ask how long the journey will take.", "Check how much the ride costs.", "Ask to stop, then say thanks."],
    phraseGroups: [[0, 5, 8, 9], [1, 6], [2, 7], [3, 4, 10]],
    phrases: [
      { arabic: "بدي أروح عدوّار المنارة، الله يسعدك.", transliteration: "Biddi arūḥ ʿa Dawwār il-Manāra, Allāh yisʿadak.", english: "I’d like to go to Al-Manara Square — thank you." },
      { arabic: "قديش بده وقت؟", transliteration: "Addēsh biddo waʾt?", english: "How long will it take?" },
      { arabic: "بقديش المشوار؟", transliteration: "B’addēsh il-mashwār?", english: "How much is the ride?" },
      { arabic: "نزّلني هون، لو سمحت.", transliteration: "Nazzilni hōn, law samaḥt.", english: "Drop me off here, please." },
      { arabic: "يسلمو، يعطيك العافية.", transliteration: "Yislamo, yaʿṭīk il-ʿāfyeh.", english: "Thanks — much appreciated." },
      { arabic: "بدّي أروح عالمدينة، لو سمحت.", transliteration: "Biddi arūḥ ʿal-madīneh, law samaḥt.", english: "I’d like to go downtown, please." },
      { arabic: "الطريق زحمة هلّق؟", transliteration: "Iṭ-ṭarīq zaḥmeh hallaʾ?", english: "Is the road busy right now?" },
      { arabic: "قديش الحساب للمنارة؟", transliteration: "Addēsh il-ḥisāb lil-Manāra?", english: "How much is it to Al-Manara?" },
      { arabic: "بدي أروح محل تاني.", transliteration: "Biddi arūḥ maḥall tāni.", english: "I want to go somewhere else." },
      { arabic: "بدي أروح مبنى الركاب ٣، لو سمحت.", transliteration: "Biddi arūḥ mabna ar-rukkāb tlāteh, law samaḥt.", english: "I’d like to go to Terminal 3, please." },
      { arabic: "ماشي، تسلم.", transliteration: "Māshi, tislam.", english: "Okay, thank you." },
    ],
  },
  {
    id: "cafe", title: "Coffee, please", arabic: "عَالقهوة", transliteration: "ʿA-l-ahwe", subtitle: "Order it your way, then make a little small talk.", duration: "6 min", level: "A1", category: "Food & shopping", tone: "friendly neighbourhood coffee shop", image: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/coffee-please-preview.mp4", tutorPortrait: "/images/coffee-barista-tutor.jpg", tutorRole: "Leen", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah café ambience", volume: 0.022 },
    voiceBrief: "Sound like a welcoming local barista. Keep the A1 order flow simple: drink, sugar or milk, takeaway or sit-in, payment. Ask a single choice at a time and leave a clean pause after every question.",
    opening: { arabic: "أهلا! شو بتحب تشرب؟", transliteration: "Ahlan! Shu btiḥibb tishrab?", english: "Hi! What would you like to drink?" }, guideIntro: "You’re at Leen’s café, ordering a coffee your way.", mission: "Order coffee exactly how you like it, then pay.", discussionPoints: ["Say hi and order a coffee.", "Choose milk or no sugar.", "Say if it is to take away.", "Check the price and say thanks."],
    phraseGroups: [[0, 5], [1, 6], [2, 7], [3, 4]],
    phrases: [
      { arabic: "بدي قهوة سادة، لو سمحت.", transliteration: "Biddi ahwe sādeh, law samaḥt.", english: "I’d like a black coffee, please." },
      { arabic: "بدون سكر.", transliteration: "Bidūn sukkar.", english: "Without sugar." },
      { arabic: "بدي إياها سفري.", transliteration: "Biddi iyyāha safarī.", english: "I’d like it to take away." },
      { arabic: "بقديش الحساب؟", transliteration: "B’addēsh il-ḥisāb?", english: "How much is it?" },
      { arabic: "يسلمو، شكراً.", transliteration: "Yislamo, shukran.", english: "Thanks so much." },
      { arabic: "أهلا، بدّي قهوة تركية، لو سمحت.", transliteration: "Ahlan, biddi ahwe turkiyyeh, law samaḥt.", english: "Hi, I’d like a Turkish coffee, please." },
      { arabic: "مع حليب، لو سمحت.", transliteration: "Maʿ ḥalīb, law samaḥt.", english: "With milk, please." },
      { arabic: "إذا ممكن، بدّي إياها هون.", transliteration: "Iza mumkin, biddi iyyāha hōn.", english: "If possible, I’d like it to drink here." },
    ],
  },
  {
    id: "neighbour", title: "Hello, neighbour", arabic: "تشرّفنا", transliteration: "Tsharrafna", subtitle: "Break the ice and make saying hello feel easy.", duration: "9 min", level: "B1", category: "Everyday life", tone: "warm, relaxed first meeting", image: "https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/hello-neighbour-preview.mp4", tutorRole: "Nour", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian neighbourhood ambience", volume: 0.018 },
    voiceBrief: "Sound like a warm new neighbour meeting someone in the building. Keep it open and conversational, with room for the learner to add detail. Encourage B1 linking words and a natural invitation, but do not make the tutor overly familiar or pushy.",
    opening: { arabic: "أهلا، أنا جارتك الجديدة. تشرّفنا.", transliteration: "Ahlan, ana jārtik il-jdīdeh. Tsharrafna.", english: "Hi, I’m your new neighbour. Nice to meet you." }, guideIntro: "You’re meeting Nour, your new neighbour, and getting to know each other.", mission: "Say hello, share a little about yourself and make a plan to chat again.", discussionPoints: ["Introduce yourself.", "Ask their name and where they are from.", "Chat about the building or area.", "Leave the door open for next time."],
    phraseGroups: [[0, 1], [2, 5], [3, 6], [4, 7]],
    phrases: [
      { arabic: "إلي فترة قصيرة بالمنطقة ولسا عم بتعرّف عليها.", transliteration: "Ilī fatra qaṣīra bil-manṭaqa w lissa ʿam btaʿarraf ʿalēha.", english: "I’ve only been in the area a short time and I’m still getting to know it." },
      { arabic: "تشرّفنا، أنا ساكن هون قريب.", transliteration: "Tsharrafna, ana sākin hōn qarīb.", english: "Nice to meet you, I live nearby." },
      { arabic: "شو اسمك؟ ومن وين؟", transliteration: "Shu ismak? W min wēn?", english: "What’s your name? And where are you from?" },
      { arabic: "شو أحسن محل قهوة حوالينا؟", transliteration: "Shu aḥsan maḥall ahwe ḥawālēna?", english: "What’s the best coffee place around here?" },
      { arabic: "إن شاء الله بنشوفك قريب.", transliteration: "In shāʾ Allāh bnshūfak qarīb.", english: "Hopefully we’ll see you soon." },
      { arabic: "إنت من أي منطقة؟", transliteration: "Inta min ay manṭaqa?", english: "Which area are you from?" },
      { arabic: "المنطقة هادية وحلوة.", transliteration: "Il-manṭaqa hādyeh w ḥilweh.", english: "The area is calm and lovely." },
      { arabic: "تشرّفنا، وإن شاء الله بنحكي قريب.", transliteration: "Tsharrafna, w in shāʾ Allāh bnḥki qarīb.", english: "Nice to meet you — hopefully we’ll chat again soon." },
    ],
  },
  {
    id: "present-tense", title: "Present tense", arabic: "شو عم تعمل اليوم؟", transliteration: "Shu ʿam taʿmel il-yōm?", subtitle: "Talk about what you’re doing today and right now.", duration: "6 min", level: "A1", category: "Everyday life", tone: "easy, casual check-in", image: "https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=800&q=85", thumbnail: "/images/present-tense-thumbnail.jpg", previewVideo: "/videos/present-tense-preview.mp4", tutorRole: "Aya", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian home ambience", volume: 0.018 },
    voiceBrief: "Sound like a friendly check-in from a close friend. Keep every A1 turn focused on one action or one place, using the present-progressive pattern عم. Prompt gently and accept very short answers before modelling one small extension.",
    opening: { arabic: "شو عم تعمل اليوم؟", transliteration: "Shu ʿam taʿmel il-yōm?", english: "What are you doing today?" }, format: "tense", tense: "Present", guideIntro: "You’re chatting with Aya about what’s happening in your day.", mission: "Talk about what you are doing now and the small things happening in your day.", discussionPoints: ["Say what you are doing now.", "Mention where you are.", "Talk about one thing you usually do.", "Ask what your friend is doing."],
    phraseGroups: [[0, 4, 8, 9, 10], [1, 5, 11, 12, 13], [2, 6, 14, 15, 16], [3, 7, 17, 18, 19]],
    phrases: [
      { arabic: "أنا عم بشتغل هلّق.", transliteration: "Ana ʿam bishtaghil hallaʾ.", english: "I’m working right now." },
      { arabic: "أنا بالبيت اليوم.", transliteration: "Ana bil-bēt il-yōm.", english: "I’m at home today." },
      { arabic: "عادةً بشرب قهوة الصبح.", transliteration: "ʿĀdeh bishrab ahwe iṣ-ṣubḥ.", english: "I usually drink coffee in the morning." },
      { arabic: "شو عم تعمل اليوم؟", transliteration: "Shu ʿam taʿmel il-yōm?", english: "What are you doing today?" },
      { arabic: "أنا عم بدرس هلّق.", transliteration: "Ana ʿam biddrus hallaʾ.", english: "I’m studying right now." },
      { arabic: "أنا برا البيت اليوم.", transliteration: "Ana barra il-bēt il-yōm.", english: "I’m out today." },
      { arabic: "عادةً بمشي الصبح.", transliteration: "ʿĀdeh bimshi iṣ-ṣubḥ.", english: "I usually walk in the morning." },
      { arabic: "وإنت شو عم تعمل؟", transliteration: "W inta shu ʿam taʿmel?", english: "And what are you doing?" },
      { arabic: "أنا عم باكل غدا هلّق.", transliteration: "Ana ʿam bākul ghada hallaʾ.", english: "I’m eating lunch right now." },
      { arabic: "أنا عم بشرب شاي.", transliteration: "Ana ʿam bashrab shāy.", english: "I’m drinking tea." },
      { arabic: "أنا عم بسمع موسيقى هلّق.", transliteration: "Ana ʿam basmaʿ mūsīqa hallaʾ.", english: "I’m listening to music right now." },
      { arabic: "بطلع هلّق.", transliteration: "Baṭlaʿ hallaʾ.", english: "I’m heading out now." },
      { arabic: "أنا بالجامعة اليوم.", transliteration: "Ana bil-jāmiʿa il-yōm.", english: "I’m at university today." },
      { arabic: "أنا عند أهلي اليوم.", transliteration: "Ana ʿind ahlī il-yōm.", english: "I’m with my family today." },
      { arabic: "عادةً بدرس بالليل.", transliteration: "ʿĀdeh biddrus bil-lēl.", english: "I usually study at night." },
      { arabic: "عادةً بطبخ بالبيت.", transliteration: "ʿĀdeh baṭbukh bil-bēt.", english: "I usually cook at home." },
      { arabic: "عادةً بتمرّن بعد الشغل.", transliteration: "ʿĀdeh btmarran baʿd ish-shughul.", english: "I usually exercise after work." },
      { arabic: "شو عم بتعمل هلّق؟", transliteration: "Shu ʿam btaʿmel hallaʾ?", english: "What are you doing right now?" },
      { arabic: "وينك اليوم؟", transliteration: "Wēnak il-yōm?", english: "Where are you today?" },
      { arabic: "شو بتعمل عادةً بالليل؟", transliteration: "Shu btaʿmel ʿādeh bil-lēl?", english: "What do you usually do in the evening?" },
    ],
  },
  {
    id: "past-tense", title: "Past tense", arabic: "شو عملت مبارح؟", transliteration: "Shu ʿamilt mbāriḥ?", subtitle: "Tell a simple story about yesterday.", duration: "7 min", level: "A2", category: "Everyday life", tone: "interested, relaxed catch-up", image: "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=800&q=85", thumbnail: "/images/past-tense-thumbnail.jpg", previewVideo: "/videos/past-tense-preview.mp4", tutorRole: "Yousef", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian home ambience", volume: 0.018 },
    voiceBrief: "Sound like an interested friend catching up after yesterday. Let the learner build a short sequence using past-tense verbs and then ask one natural follow-up. Keep corrections light: model the corrected phrase once and keep the conversation moving.",
    opening: { arabic: "شو عملت مبارح؟", transliteration: "Shu ʿamilt mbāriḥ?", english: "What did you do yesterday?" }, format: "tense", tense: "Past", guideIntro: "You’re catching up with Yousef, talking through yesterday.", mission: "Talk through yesterday using a few everyday past-tense verbs.", discussionPoints: ["Say where you went yesterday.", "Mention what you ate or drank.", "Say who you saw.", "Ask your friend about their day."],
    phraseGroups: [[0, 4, 8, 9, 19], [1, 5, 12, 13, 14], [2, 6, 10, 11, 15], [3, 7, 16, 17, 18]],
    phrases: [
      { arabic: "رحت عالسوق مبارح.", transliteration: "Riḥt ʿa-s-sūq mbāriḥ.", english: "I went to the market yesterday." },
      { arabic: "أكلت شاورما وشربت قهوة.", transliteration: "Akalt shāwarma w shribt ahwe.", english: "I ate shawarma and drank coffee." },
      { arabic: "شفت صاحبي بعد الشغل.", transliteration: "Shuft ṣāḥbi baʿd ish-shughul.", english: "I saw my friend after work." },
      { arabic: "شو صار معك مبارح؟", transliteration: "Shu ṣār maʿak mbāriḥ?", english: "What happened with you yesterday?" },
      { arabic: "رحت عند أهلي بعد الشغل.", transliteration: "Riḥt ʿind ahlī baʿd ish-shughul.", english: "I went to my family’s place after work." },
      { arabic: "شربت شاي بالبيت.", transliteration: "Shribt shāy bil-bēt.", english: "I drank tea at home." },
      { arabic: "قعدت مع صحابي شوي.", transliteration: "Qaʿadt maʿ ṣḥābi shway.", english: "I spent some time with my friends." },
      { arabic: "وإنت شو عملت مبارح؟", transliteration: "W inta shu ʿamilt mbāriḥ?", english: "And what did you do yesterday?" },
      { arabic: "طلعت مع صحابي بالليل.", transliteration: "Ṭliʿt maʿ ṣḥābi bil-lēl.", english: "I went out with my friends in the evening." },
      { arabic: "رحت عالجامعة الصبح.", transliteration: "Riḥt ʿal-jāmiʿa iṣ-ṣubḥ.", english: "I went to university in the morning." },
      { arabic: "زرت خالتي.", transliteration: "Zirt khālti.", english: "I visited my aunt." },
      { arabic: "درست شوي بالليل.", transliteration: "Drast shway bil-lēl.", english: "I studied a little in the evening." },
      { arabic: "أكلت أكل طيب عالغدا.", transliteration: "Akalt akel ṭayyib ʿal-ghada.", english: "I ate a tasty lunch." },
      { arabic: "شربت عصير بعد الغدا.", transliteration: "Shribt ʿaṣīr baʿd il-ghada.", english: "I drank juice after lunch." },
      { arabic: "طبخت عشا بالبيت.", transliteration: "Ṭabakht ʿasha bil-bēt.", english: "I cooked dinner at home." },
      { arabic: "حضرت فيلم مع أخوي.", transliteration: "Ḥaḍart fīlm maʿ akhūy.", english: "I watched a film with my brother." },
      { arabic: "كيف كان يومك مبارح؟", transliteration: "Kēf kān yōmak mbāriḥ?", english: "How was your day yesterday?" },
      { arabic: "شفت حدا بعد الشغل؟", transliteration: "Shuft ḥada baʿd ish-shughul?", english: "Did you see anyone after work?" },
      { arabic: "شو عملت بعد الشغل؟", transliteration: "Shu ʿamilt baʿd ish-shughul?", english: "What did you do after work?" },
      { arabic: "ضليت بالبيت وارتحت شوي.", transliteration: "Ḍallēt bil-bēt w irtaḥt shway.", english: "I stayed at home and rested a little." },
    ],
  },
  {
    id: "pharmacy", title: "At the pharmacy", arabic: "عَالصيدلية", transliteration: "ʿA-ṣ-ṣaydaliyyeh", subtitle: "Ask for simple medicine and understand how to use it.", duration: "7 min", level: "A1", category: "Everyday life", tone: "calm, reassuring neighbourhood pharmacist", image: "https://images.unsplash.com/photo-1587854692152-cbe660dbde88?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/pharmacy-preview.mp4", tutorRole: "Rami", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah pharmacy ambience", volume: 0.014 },
    voiceBrief: "Sound like a calm, helpful pharmacist in Ramallah. Keep this A1 exchange limited to a simple non-emergency request: a headache or a cold, asking what is available, how often to take it, and the price. Ask one question at a time and advise the learner to speak to a clinician for serious, severe, or persistent symptoms; do not diagnose or give medical advice beyond the scenario's simple scripted language.",
    opening: { arabic: "أهلا، شو في؟", transliteration: "Ahlan, shu fī?", english: "Hi, what do you need?" }, guideIntro: "You’re at a local pharmacy and need something simple for a headache.", mission: "Ask for simple medicine, check how to take it and pay.", discussionPoints: ["Say what simple symptom you have.", "Ask for a suitable medicine.", "Ask how often to take it.", "Check the price and say thanks."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "عندي وجع راس.", transliteration: "ʿIndī wajaʿ rās.", english: "I have a headache." },
      { arabic: "في دوا للصداع؟", transliteration: "Fī dawa lil-ṣudāʿ?", english: "Do you have medicine for a headache?" },
      { arabic: "كيف بستعمله؟", transliteration: "Kēf bastaʿmlo?", english: "How do I use it?" },
      { arabic: "بقديش الحساب؟ شكراً.", transliteration: "B'addēsh il-ḥisāb? Shukran.", english: "How much is it? Thank you." },
      { arabic: "حاسس حالي تعبان شوي.", transliteration: "Ḥāses ḥālī taʿbān shway.", english: "I’m feeling a little unwell." },
      { arabic: "ممكن شي للرشح؟", transliteration: "Mumkin shī lil-rashaḥ?", english: "Could I have something for a cold?" },
      { arabic: "كم مرة باليوم؟", transliteration: "Kam marra bil-yōm?", english: "How many times a day?" },
      { arabic: "يعطيك العافية، شكراً.", transliteration: "Yaʿṭīk il-ʿāfyeh, shukran.", english: "Thank you very much." },
    ],
  },
  {
    id: "bakery", title: "At the bakery", arabic: "عَالفرن", transliteration: "ʿA-l-furn", subtitle: "Ask what is fresh and pick up bread for home.", duration: "6 min", level: "A1", category: "Food & shopping", tone: "friendly busy neighbourhood baker", image: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/bakery-preview.mp4", tutorRole: "Huda", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/market-place-jerusalem.mp3", label: "Ramallah bakery ambience", volume: 0.022 },
    voiceBrief: "Sound like a friendly neighbourhood baker in Ramallah. Keep the A1 interaction practical: ask what is fresh, order bread or manaqeesh, choose a quantity, then ask for the total. Offer only one simple extra item at a time.",
    opening: { arabic: "أهلا! شو بدّك من الفرن؟", transliteration: "Ahlan! Shu biddak min il-furn?", english: "Hi! What would you like from the bakery?" }, guideIntro: "You’re stopping at the bakery to pick up fresh bread and something warm.", mission: "Ask what is fresh, order bread and pay.", discussionPoints: ["Ask what is fresh.", "Order bread or manaqeesh.", "Say how many you want.", "Check the total and say thanks."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "شو طالع طازة هلّق؟", transliteration: "Shu ṭāleʿ ṭāzeh hallaʾ?", english: "What has just come out fresh?" },
      { arabic: "بدي ربطة خبز، لو سمحت.", transliteration: "Biddi rabṭet khubz, law samaḥt.", english: "I’d like a bag of bread, please." },
      { arabic: "بدّي اثنين منقوشة زعتر.", transliteration: "Biddi ithnēn manʾūshet zaʿtar.", english: "I’d like two za’atar manaqeesh." },
      { arabic: "بقديش الكل؟ شكراً.", transliteration: "B'addēsh il-kill? Shukran.", english: "How much is everything? Thank you." },
      { arabic: "في خبز سخن؟", transliteration: "Fī khubz sikhِن?", english: "Do you have warm bread?" },
      { arabic: "بدي منقوشة جبنة كمان.", transliteration: "Biddi manʾūshet jibneh kamān.", english: "I’d like a cheese manoushe too." },
      { arabic: "واحدة بس، لو سمحت.", transliteration: "Waḥdeh bass, law samaḥt.", english: "Just one, please." },
      { arabic: "يسلمو، نهارك سعيد.", transliteration: "Yislamo, nahārak saʿīd.", english: "Thanks, have a lovely day." },
    ],
  },
  {
    id: "directions", title: "Find your way", arabic: "وين الطريق؟", transliteration: "Wēn iṭ-ṭarīq?", subtitle: "Ask for directions and make sure you are heading the right way.", duration: "7 min", level: "A1", category: "Travel & transport", tone: "helpful passer-by on a busy Ramallah street", image: "https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/find-your-way-preview.mp4", tutorRole: "Tareq", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/ramallah-street.mp3", label: "Ramallah street ambience", volume: 0.025 },
    voiceBrief: "Sound like a helpful person on a Ramallah street. Keep the A1 exchange to one familiar landmark, simple direction words such as straight and right, checking whether it is near, and a warm thanks. Never introduce unsafe routing or a confusing chain of landmarks.",
    opening: { arabic: "أهلا، بدك مساعدة؟", transliteration: "Ahlan, biddak musāʿadeh?", english: "Hi, do you need help?" }, guideIntro: "You’re walking in town and need simple directions to a familiar landmark.", mission: "Ask where a place is and understand the basic direction.", discussionPoints: ["Ask where the landmark is.", "Ask if it is near.", "Check the direction.", "Thank the person helping you."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "لو سمحت، وين دوّار المنارة؟", transliteration: "Law samaḥt, wēn Dawwār il-Manāra?", english: "Excuse me, where is Al-Manara Square?" },
      { arabic: "بعيد من هون؟", transliteration: "Baʿīd min hōn?", english: "Is it far from here?" },
      { arabic: "بمشي دغري؟", transliteration: "Bamshi dughri?", english: "Do I go straight?" },
      { arabic: "شكراً كتير، يسلمو.", transliteration: "Shukran ktīr, yislamo.", english: "Thank you so much." },
      { arabic: "وين أقرب موقف باص؟", transliteration: "Wēn aqrab mawʾaf bāṣ?", english: "Where is the nearest bus stop?" },
      { arabic: "قريب ولا بعيد؟", transliteration: "Qarīb walla baʿīd?", english: "Is it near or far?" },
      { arabic: "بلف يمين هون؟", transliteration: "Baliff yamīn hōn?", english: "Do I turn right here?" },
      { arabic: "يعطيك العافية.", transliteration: "Yaʿṭīk il-ʿāfyeh.", english: "Thank you." },
    ],
  },
  {
    id: "prayer-time", title: "Ask about prayer time", arabic: "أي ساعة صلاة الظهر؟", transliteration: "Ay sāʿa ṣalāt iẓ-ẓuhr?", subtitle: "Ask about Dhuhr, the mosque and when to come back.", duration: "6 min", level: "A1", category: "Travel & transport", tone: "calm, respectful mosque guide", image: "https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/find-your-way-preview.mp4", tutorRole: "Tareq", tutorVoice: "Puck", tutorVoiceProfile: "male", speechLocale: "Jordanian", ambience: { src: "/audio/ramallah-street.mp3", label: "quiet courtyard ambience", volume: 0.012 },
    voiceBrief: "Sound like a calm, respectful mosque guide in an Amman practice scene. Help the learner ask about Dhuhr, check whether the mosque is nearby and make a simple plan to return afterwards. Prayer times in this role-play are examples for language practice, never live religious guidance.",
    opening: { arabic: "أهلا، كيف بقدر أساعدك؟", transliteration: "Ahlan, kēf baqdar asāʿdak?", english: "Hi, how can I help you?" }, guideIntro: "You’re nearby and want to ask about Dhuhr prayer and the mosque.", mission: "Ask about Dhuhr, find the mosque and make a simple plan for afterwards.", discussionPoints: ["Ask what time Dhuhr prayer is.", "Ask whether the mosque is nearby.", "Ask if there is much walking.", "Say when you will come back and thank the guide."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "أي ساعة صلاة الظهر؟", transliteration: "Ay sāʿa ṣalāt iẓ-ẓuhr?", english: "What time is Dhuhr prayer?" },
      { arabic: "المسجد قريب من هون؟", transliteration: "Il-masjid qarīb min hōn?", english: "Is the mosque near here?" },
      { arabic: "في مشي كثير للمسجد؟", transliteration: "Fī mashi kthīr lil-masjid?", english: "Is there much walking to the mosque?" },
      { arabic: "بشوفك ورا الظهر، إن شاء الله.", transliteration: "Bshūfak warā iẓ-ẓuhr, in shāʾ Allāh.", english: "I’ll see you after Dhuhr, God willing." },
      { arabic: "قديش ضايل على صلاة الظهر؟", transliteration: "Addēsh ḍāyil ʿa ṣalāt iẓ-ẓuhr?", english: "How long until Dhuhr prayer?" },
      { arabic: "بمشي دغري للمسجد؟", transliteration: "Bamshi dughri lil-masjid?", english: "Do I walk straight to the mosque?" },
      { arabic: "خَوِيس، فهمت.", transliteration: "Khwais, fihimt.", english: "Good, I understand." },
      { arabic: "ماشي، تسلم.", transliteration: "Māshi, tislam.", english: "Okay, thank you." },
    ],
  },
  {
    id: "invite-a-friend", title: "Make a plan", arabic: "نطلع سوا", transliteration: "Niṭlaʿ sawa", subtitle: "Invite a friend out and agree on a time and place.", duration: "8 min", level: "A2", category: "Friends & family", tone: "easy, warm chat between friends", image: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/make-a-plan-preview.mp4", tutorRole: "Lina", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Ramallah evening ambience", volume: 0.018 },
    voiceBrief: "Sound like a close friend making a low-pressure plan in Ramallah. Help the learner invite someone for coffee or dinner, offer a time, agree on a place, and close warmly. Keep the pace natural; if the learner's first time does not work, suggest one alternative rather than turning it into a long schedule.",
    opening: { arabic: "أهلا! شو أخبارك؟", transliteration: "Ahlan! Shu akhbārak?", english: "Hi! How are things?" }, guideIntro: "You’re messaging a friend and want to make an easy plan to meet up.", mission: "Invite a friend out and agree on a time and place.", discussionPoints: ["Invite your friend out.", "Suggest a time.", "Choose a place.", "Confirm the plan warmly."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "شو رأيك نطلع عالقهوة؟", transliteration: "Shu raʾyak niṭlaʿ ʿal-ahwe?", english: "What do you think about going for coffee?" },
      { arabic: "إنت فاضي اليوم بالمساء؟", transliteration: "Inta fāḍi il-yōm bil-masā?", english: "Are you free this evening?" },
      { arabic: "خلّينا نلتقي جنب الدوّار.", transliteration: "Khallēna niltaʾi janb id-dawwār.", english: "Let’s meet near the roundabout." },
      { arabic: "تمام، بشوفك هناك.", transliteration: "Tamām, bshūfak hnāk.", english: "Great, I’ll see you there." },
      { arabic: "بدك نطلع نتعشّى؟", transliteration: "Biddak niṭlaʿ ntaʿashsha?", english: "Do you want to go out for dinner?" },
      { arabic: "شو رأيك الساعة سبعة؟", transliteration: "Shu raʾyak is-sāʿa sabʿa?", english: "What do you think about seven o’clock?" },
      { arabic: "نلتقي بالمطعم الجديد؟", transliteration: "Niltaʾi bil-maṭʿam il-jdīd?", english: "Shall we meet at the new restaurant?" },
      { arabic: "يلا، بنحكي بعدين.", transliteration: "Yalla, bnḥki baʿdēn.", english: "Alright, we’ll talk later." },
    ],
  },
  {
    id: "book-an-appointment", title: "Book an appointment", arabic: "بدي موعد", transliteration: "Biddi mawʿid", subtitle: "Call ahead, choose a time and confirm your appointment.", duration: "8 min", level: "A2", category: "Everyday life", tone: "warm, organised salon receptionist", image: "https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/book-an-appointment-preview.mp4", tutorRole: "Maya", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah salon ambience", volume: 0.014 },
    voiceBrief: "Sound like a friendly, organised receptionist at a neighbourhood salon in Ramallah. Help the learner ask for an appointment, say what service they need, choose a day or time, and confirm it. Keep the choices simple and do not invent prices or availability beyond the immediate turn.",
    opening: { arabic: "أهلا، كيف بقدر أساعدك؟", transliteration: "Ahlan, kēf baqdar asāʿdak?", english: "Hi, how can I help you?" }, guideIntro: "You’re calling a local salon to make a simple appointment.", mission: "Book an appointment and confirm the time.", discussionPoints: ["Say what appointment you need.", "Ask about a day or time.", "Choose a time that works.", "Confirm the appointment politely."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "بدي أحجز موعد للحلاقة.", transliteration: "Biddi aḥjiz mawʿid lil-ḥalāʾa.", english: "I’d like to book a haircut." },
      { arabic: "في موعد بكرا؟", transliteration: "Fī mawʿid bukra?", english: "Do you have an appointment tomorrow?" },
      { arabic: "الساعة خمسة بتناسبني.", transliteration: "Is-sāʿa khamse btnāsibni.", english: "Five o’clock works for me." },
      { arabic: "تمام، بشوفك وقتها.", transliteration: "Tamām, bshūfak waqtaha.", english: "Great, I’ll see you then." },
      { arabic: "ممكن أحجز موعد؟", transliteration: "Mumkin aḥjiz mawʿid?", english: "Can I book an appointment?" },
      { arabic: "في عندك وقت بعد العصر؟", transliteration: "Fī ʿindak waqt baʿd il-ʿaṣr?", english: "Do you have time in the afternoon?" },
      { arabic: "الساعة ستة أحسن إلي.", transliteration: "Is-sāʿa sitte aḥsan ilī.", english: "Six o’clock is better for me." },
      { arabic: "شكراً، ثبّتلي الموعد.", transliteration: "Shukran, thabbitlī il-mawʿid.", english: "Thanks, please confirm the appointment for me." },
    ],
  },
  {
    id: "clothes-shop", title: "At the clothes shop", arabic: "بدي قياس", transliteration: "Biddi qiyās", subtitle: "Find your size, try something on and check the price.", duration: "7 min", level: "A1", category: "Food & shopping", tone: "helpful, relaxed shop assistant", image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/clothes-shop-preview.mp4", tutorRole: "Nadine", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah clothes shop ambience", volume: 0.014 },
    voiceBrief: "Sound like a helpful shop assistant in Ramallah. Keep the A1 exchange practical: ask what the learner is looking for, offer a size or colour, help them ask to try it on, and state the price only if asked. Use one choice at a time.",
    opening: { arabic: "أهلا! شو بدّك تدور؟", transliteration: "Ahlan! Shu biddak tdawwer?", english: "Hi! What are you looking for?" }, guideIntro: "You’re looking for a simple top and want to make sure it fits.", mission: "Find your size, try it on and check the price.", discussionPoints: ["Say what you are looking for.", "Ask for your size or another colour.", "Ask to try it on.", "Check the price and decide."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "بدي قميص أبيض، لو سمحت.", transliteration: "Biddi qamīṣ abyaḍ, law samaḥt.", english: "I’d like a white shirt, please." },
      { arabic: "في قياس أكبر؟", transliteration: "Fī qiyās akbar?", english: "Do you have a bigger size?" },
      { arabic: "ممكن أجرّبه؟", transliteration: "Mumkin ajarrbo?", english: "Can I try it on?" },
      { arabic: "بقديش هاد؟", transliteration: "B'addēsh hād?", english: "How much is this?" },
      { arabic: "بدّي بنطلون أسود.", transliteration: "Biddi banṭalōn aswad.", english: "I’d like black trousers." },
      { arabic: "في منه أزرق؟", transliteration: "Fī minno azraq?", english: "Do you have it in blue?" },
      { arabic: "وين غرفة القياس؟", transliteration: "Wēn ghurfet il-qiyās?", english: "Where is the changing room?" },
      { arabic: "تمام، باخده. شكراً.", transliteration: "Tamām, bākhdo. Shukran.", english: "Great, I’ll take it. Thank you." },
    ],
  },
  {
    id: "visit-at-home", title: "Visiting at home", arabic: "زيارة بالبيت", transliteration: "Ziyāra bil-bēt", subtitle: "Greet the family, accept a drink and make warm small talk.", duration: "9 min", level: "A2", category: "Friends & family", tone: "warm, generous family host", image: "https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/visit-at-home-preview.mp4", tutorRole: "Um Sami", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian home ambience", volume: 0.018 },
    voiceBrief: "Sound like a warm Palestinian host welcoming a friend into her home. Help the learner greet the family, accept or politely decline coffee or tea, say something kind about the home or food, and leave with a warm goodbye. Keep it relaxed and never pressure the learner to disclose personal information.",
    opening: { arabic: "يا أهلا وسهلا! تفضّل.", transliteration: "Yā ahlan w sahlan! Tfaḍḍal.", english: "Welcome! Come in." }, guideIntro: "You’re visiting a friend’s family at home for the first time.", mission: "Greet the family, accept a drink and make a warm goodbye.", discussionPoints: ["Greet the host warmly.", "Accept or politely decline a drink.", "Make a kind comment or small talk.", "Say goodbye and thank the family."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "أهلا، يسلمو عالدعوة.", transliteration: "Ahlan, yislamo ʿad-daʿwe.", english: "Hi, thanks for the invitation." },
      { arabic: "آه، بدي قهوة لو سمحت.", transliteration: "Āh, biddi ahwe law samaḥt.", english: "Yes, I’d like coffee please." },
      { arabic: "ما شاء الله، البيت كتير حلو.", transliteration: "Mā shāʾ Allāh, il-bēt ktīr ḥilw.", english: "What a lovely home." },
      { arabic: "شكراً كتير، انبسطت.", transliteration: "Shukran ktīr, inbasaṭt.", english: "Thank you so much, I had a lovely time." },
      { arabic: "تشرّفنا، يسلمو إيديك.", transliteration: "Tsharrafna, yislamo īdēki.", english: "Lovely to meet you — thank you for everything." },
      { arabic: "لا، شكراً، أنا تمام.", transliteration: "Lā, shukran, ana tamām.", english: "No thank you, I’m fine." },
      { arabic: "الأكل زاكي كتير.", transliteration: "Il-akil zāki ktīr.", english: "The food is really delicious." },
      { arabic: "إن شاء الله بنشوفكم قريب.", transliteration: "In shāʾ Allāh bnshūfkom qarīb.", english: "Hopefully we’ll see you soon." },
    ],
  },
  {
    id: "phone-shop", title: "Phone help", arabic: "مشكلة بالموبايل", transliteration: "Mushkileh bil-mobāyl", subtitle: "Top up your phone or explain a simple problem.", duration: "8 min", level: "A2", category: "Everyday life", tone: "patient mobile shop assistant", image: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/phone-help-preview.mp4", tutorRole: "Fadi", tutorVoice: "Puck", tutorVoiceProfile: "male", ambience: { src: "/audio/rukab-street-shop.mp3", label: "Ramallah phone shop ambience", volume: 0.014 },
    voiceBrief: "Sound like a patient assistant at a small mobile shop in Ramallah. Help the learner top up their phone or describe a simple data problem, ask what option is available, confirm the number, and finish the purchase. Do not request or repeat real private phone numbers or account details.",
    opening: { arabic: "أهلا، كيف بقدر أساعدك؟", transliteration: "Ahlan, kēf baqdar asāʿdak?", english: "Hi, how can I help you?" }, guideIntro: "You’re at a phone shop and need more credit or mobile data.", mission: "Ask for phone credit or data and confirm the top-up.", discussionPoints: ["Say what you need help with.", "Ask for credit or data.", "Confirm the amount.", "Thank the assistant and finish."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "بدي أشحن خطي.", transliteration: "Biddi ashiḥan khaṭṭi.", english: "I’d like to top up my line." },
      { arabic: "بدي إنترنت كمان.", transliteration: "Biddi internet kamān.", english: "I’d like data too." },
      { arabic: "بدي بعشرة شيكل.", transliteration: "Biddi bi-ʿashra shēkel.", english: "I’d like ten shekels’ worth." },
      { arabic: "تمام، شكراً إلك.", transliteration: "Tamām, shukran ilak.", english: "Great, thank you." },
      { arabic: "الإنترنت عندي مش شغّال.", transliteration: "Il-internet ʿindī mish shaghghāl.", english: "My internet isn’t working." },
      { arabic: "في باقة إنترنت؟", transliteration: "Fī bāqe internet?", english: "Is there a data package?" },
      { arabic: "هيك تمام.", transliteration: "Hēk tamām.", english: "That’s fine." },
      { arabic: "يعطيك العافية.", transliteration: "Yaʿṭīk il-ʿāfyeh.", english: "Thank you." },
    ],
  },
  {
    id: "bank-atm", title: "At the ATM", arabic: "عَالصراف", transliteration: "ʿA-ṣ-ṣarrāf", subtitle: "Find cash, ask for the ATM and handle a simple card problem.", duration: "8 min", level: "A2", category: "Everyday life", tone: "calm, discreet bank clerk", image: "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/bank-atm-preview.mp4", tutorRole: "Sahar", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/ramallah-street.mp3", label: "Ramallah bank ambience", volume: 0.012 },
    voiceBrief: "Sound like a calm, discreet bank clerk in Ramallah. Help the learner find the ATM, ask whether it accepts their card, explain a simple card issue without collecting private financial details, and direct them to appropriate in-person help. Never ask for, repeat, or simulate PINs, account numbers, balances, or card numbers.",
    opening: { arabic: "أهلا، تفضّل.", transliteration: "Ahlan, tfaḍḍal.", english: "Hi, how can I help?" }, guideIntro: "You need to find the ATM and withdraw some cash safely.", mission: "Find the ATM, ask a simple question and finish safely.", discussionPoints: ["Ask where the ATM is.", "Ask if it accepts your card.", "Describe a simple card problem.", "Thank the clerk and finish."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "لو سمحت، وين الصرّاف؟", transliteration: "Law samaḥt, wēn iṣ-ṣarrāf?", english: "Excuse me, where is the ATM?" },
      { arabic: "بقدر أسحب كاش من هون؟", transliteration: "Baqdar asḥab kāsh min hōn?", english: "Can I withdraw cash here?" },
      { arabic: "الكرت مش عم يشتغل.", transliteration: "Il-kart mish ʿam yishtighil.", english: "My card isn’t working." },
      { arabic: "شكراً، بروح عالشباك.", transliteration: "Shukran, barūḥ ʿash-shubbāk.", english: "Thanks, I’ll go to the counter." },
      { arabic: "في صرّاف قريب؟", transliteration: "Fī ṣarrāf qarīb?", english: "Is there an ATM nearby?" },
      { arabic: "الكرت بينفع هون؟", transliteration: "Il-kart binfaʿ hōn?", english: "Does the card work here?" },
      { arabic: "ممكن تساعدني بدون ما أعطيك التفاصيل؟", transliteration: "Mumkin tsāʿidni bidūn mā aʿṭīk it-tafāṣīl?", english: "Can you help me without me giving you the details?" },
      { arabic: "يعطيك العافية، شكراً.", transliteration: "Yaʿṭīk il-ʿāfyeh, shukran.", english: "Thank you very much." },
    ],
  },
  {
    id: "weekend-trip", title: "Plan a weekend trip", arabic: "رحلة نهاية الأسبوع", transliteration: "Riḥlet nihāyet il-usbūʿ", subtitle: "Choose a place, organise the journey and make a simple plan.", duration: "10 min", level: "B1", category: "Travel & transport", tone: "enthusiastic, practical friend planning a day out", image: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=85", previewVideo: "/videos/weekend-trip-preview.mp4", tutorRole: "Yara", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/ramallah-street.mp3", label: "Ramallah weekend ambience", volume: 0.018 },
    voiceBrief: "Sound like an enthusiastic but practical friend planning a weekend trip. Help the learner compare two simple options, say what they prefer and why, arrange transport and a meeting time, then divide one small responsibility. Keep the conversation grounded and avoid inventing bookings, prices, or risky travel details.",
    opening: { arabic: "شو رأيك نطلع مشوار نهاية الأسبوع؟", transliteration: "Shu raʾyak niṭlaʿ mishwār nihāyet il-usbūʿ?", english: "What do you think about taking a trip this weekend?" }, guideIntro: "You and a friend are planning a simple weekend day trip together.", mission: "Choose a place, arrange transport and agree on a plan.", discussionPoints: ["Suggest a place to go.", "Say what you prefer and why.", "Arrange transport and a time.", "Confirm who will bring what."],
    phraseGroups: [[0, 4], [1, 5], [2, 6], [3, 7]],
    phrases: [
      { arabic: "شو رأيك نروح عأريحا؟", transliteration: "Shu raʾyak nrūḥ ʿa-Arīḥa?", english: "What do you think about going to Jericho?" },
      { arabic: "أنا بفضّل مكان هادي وطبيعة.", transliteration: "Ana bfaḍḍil makān hādi w ṭabīʿa.", english: "I prefer somewhere calm with nature." },
      { arabic: "نروح بالسيارة الصبح بكير؟", transliteration: "Nrūḥ bis-sayyāra iṣ-ṣubḥ bkīr?", english: "Shall we go by car early in the morning?" },
      { arabic: "أنا بجيب مي وسندويشات.", transliteration: "Ana bījīb mayy w sandwīshāt.", english: "I’ll bring water and sandwiches." },
      { arabic: "خلّينا نطلع عالبحر.", transliteration: "Khallēna niṭlaʿ ʿal-baḥr.", english: "Let’s go to the sea." },
      { arabic: "بدي مكان نقدر نمشي فيه شوي.", transliteration: "Biddi makān niqdar nimshi fīh shway.", english: "I want somewhere we can walk a little." },
      { arabic: "نلتقي الساعة ثمانية؟", transliteration: "Niltaʾi is-sāʿa tmāne?", english: "Shall we meet at eight?" },
      { arabic: "تمام، أنا برتّب الأكل.", transliteration: "Tamām, ana brattib il-akil.", english: "Great, I’ll sort out the food." },
    ],
  },
  {
    id: "future-tense", title: "Future tense", arabic: "شو رَح تعمل بكرا؟", transliteration: "Shu raḥ taʿmel bukra?", subtitle: "Make a simple plan for tomorrow.", duration: "7 min", level: "A2", category: "Everyday life", tone: "friendly, practical planning", image: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=800&q=85", thumbnail: "/images/future-tense-thumbnail.jpg", previewVideo: "/videos/future-tense-preview.mp4", tutorRole: "Hala", tutorVoice: "Kore", tutorVoiceProfile: "female", ambience: { src: "/audio/palestinian-village-backyard.mp3", label: "Palestinian home ambience", volume: 0.018 },
    voiceBrief: "Sound like a friend making an everyday plan for tomorrow. Help the learner suggest an activity, time and place in a natural back-and-forth. Keep the A2 language familiar, but invite one reason or preference after the learner has made the basic plan.",
    opening: { arabic: "شو رح تعمل بكرا؟", transliteration: "Shu raḥ taʿmel bukra?", english: "What will you do tomorrow?" }, format: "tense", tense: "Future", guideIntro: "You’re planning tomorrow with Hala and making a simple plan together.", mission: "Make a friendly plan for tomorrow using everyday Palestinian Arabic.", discussionPoints: ["Say what you want to do tomorrow.", "Choose a time to meet.", "Suggest a place.", "Wrap up the plan warmly."],
    phraseGroups: [[0, 4, 8, 9, 10, 11], [1, 5, 14, 15], [2, 6, 12, 13, 16, 17], [3, 7, 18, 19]],
    phrases: [
      { arabic: "رح أروح عالقهوة بكرا.", transliteration: "Raḥ arūḥ ʿal-ahwe bukra.", english: "I’ll go for coffee tomorrow." },
      { arabic: "ممكن نلتقي الساعة خمسة؟", transliteration: "Mumkin niltaʾi is-sāʿa khamse?", english: "Can we meet at five o’clock?" },
      { arabic: "شو رأيك نروح عالقهوة جنب البيت؟", transliteration: "Shu raʾyak nrūḥ ʿal-ahwe janb il-bēt?", english: "What do you think about going to the café near home?" },
      { arabic: "إن شاء الله بنشوف بعض.", transliteration: "In shāʾ Allāh bnshūf baʿḍ.", english: "Hopefully we’ll see each other." },
      { arabic: "رح أزور أهلي بكرا.", transliteration: "Raḥ azūr ahlī bukra.", english: "I’ll visit my family tomorrow." },
      { arabic: "شو رأيك نلتقي بعد العصر؟", transliteration: "Shu raʾyak niltaʾi baʿd il-ʿaṣr?", english: "What do you think about meeting in the afternoon?" },
      { arabic: "خلّينا نروح عالسوق.", transliteration: "Khallēna nrūḥ ʿa-s-sūq.", english: "Let’s go to the market." },
      { arabic: "تمام، بشوفك بكرا إن شاء الله.", transliteration: "Tamām, bshūfak bukra in shāʾ Allāh.", english: "Great, I’ll see you tomorrow, God willing." },
      { arabic: "رح أطلع مع صحابي بالليل.", transliteration: "Raḥ aṭlaʿ maʿ ṣḥābi bil-lēl.", english: "I’ll go out with my friends in the evening." },
      { arabic: "رح أدرس شوي بعد الشغل.", transliteration: "Raḥ adrus shway baʿd ish-shughul.", english: "I’ll study a little after work." },
      { arabic: "رح آكل عشا مع أهلي بكرا.", transliteration: "Raḥ ākul ʿasha maʿ ahlī bukra.", english: "I’ll eat dinner with my family tomorrow." },
      { arabic: "رح أشرب قهوة الصبح.", transliteration: "Raḥ ashrab ahwe iṣ-ṣubḥ.", english: "I’ll drink coffee in the morning." },
      { arabic: "رح أروح عالجامعة بكرا.", transliteration: "Raḥ arūḥ ʿal-jāmiʿa bukra.", english: "I’ll go to university tomorrow." },
      { arabic: "رح أزور صاحبتي بكرا.", transliteration: "Raḥ azūr ṣāḥbti bukra.", english: "I’ll visit my friend tomorrow." },
      { arabic: "ممكن نلتقي بعد الشغل؟", transliteration: "Mumkin niltaʾi baʿd ish-shughul?", english: "Can we meet after work?" },
      { arabic: "شو رأيك الساعة ستة؟", transliteration: "Shu raʾyak is-sāʿa sitte?", english: "What do you think about six o’clock?" },
      { arabic: "خلّينا نتعشّى برا.", transliteration: "Khallēna ntaʿashsha barra.", english: "Let’s have dinner out." },
      { arabic: "رح نروح نزور أهلي.", transliteration: "Raḥ nrūḥ nzūr ahlī.", english: "We’ll go and visit my family." },
      { arabic: "ببعتلك لما أخلص.", transliteration: "Bbaʿatlak lamma akhlaṣ.", english: "I’ll message you when I finish." },
      { arabic: "يلا، بنحكي بكرا.", transliteration: "Yalla, bnḥki bukra.", english: "Alright, we’ll talk tomorrow." },
    ],
  },
];

export const scenarios: Scenario[] = scenarioDefinitions.map((scenario) => ({
  ...scenario,
  // The scenario banner is wide while the Sora master is portrait. Anchor its
  // crop near the face rather than the middle of the subject's torso.
  previewPosition: scenario.previewPosition ?? "center 12%",
  // Keep the live tutor visually continuous with the scenario preview. The
  // older avatar clips were generated separately and could show another actor.
  avatarVideo: scenario.previewVideo,
}));

export function getScenario(id: string): Scenario | undefined {
  return scenarios.find((scenario) => scenario.id === id);
}
