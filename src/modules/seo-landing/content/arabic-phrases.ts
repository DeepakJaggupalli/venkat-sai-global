/**
 * "Arabic for work": a printable phrasebook for Indian workers going to a job in the UAE, Saudi Arabia, Qatar, Kuwait,
 * Oman or Bahrain. Each phrase has the Arabic, a sound guide in English letters, the same sound in Telugu and Hindi
 * letters, and an optional note.
 *
 * Content rules: the everyday Gulf word first, with the formal Arabic word in the note where they differ; no salary
 * amounts, statistics or promises; anything uncertain is left out. Arabic is written without vowel marks.
 * The sound guides follow one scheme (explained on the page): long vowels doubled (aa, ee, oo), kh / gh / q for the
 * throat sounds (Hindi nukta letters, nearest Telugu letters), th as in think (Telugu థ, Hindi थ), and dh as in this,
 * which also stands for the Gulf sound of ض and ظ (Telugu ద, Hindi द).
 */

export const ARABIC_FOR_WORK_PATH = "/arabic-for-work";

export type ArabicPhrase = {
  /** Stable id, e.g. "safety-fire". */
  id: string;
  /** English meaning. */
  english: string;
  /** Arabic script, without vowel marks. */
  arabic: string;
  /** Sound guide in English letters. */
  latin: string;
  /** The same sound in Telugu letters. */
  telugu: string;
  /** The same sound in Hindi (Devanagari) letters. */
  hindi: string;
  /** Short English note: where it is seen, the formal Arabic word, or the form for a woman. */
  note?: string;
  /** Numbers only: the normal digits and the Eastern Arabic digits. */
  digits?: { western: string; eastern: string };
};

export type PhraseGroup = {
  /** In-page anchor, e.g. "safety". */
  id: string;
  title: string;
  intro: string;
  phrases: ArabicPhrase[];
};

/** Safety first: the page shows the groups in this order. */
export const PHRASE_GROUPS: PhraseGroup[] = [
  {
    id: "safety",
    title: "Safety",
    intro: "Learn these first. Some of them are written on signs at work and in buildings.",
    phrases: [
      { id: "safety-danger", english: "Danger", arabic: "خطر", latin: "khatar", telugu: "ఖతర్", hindi: "ख़तर", note: "On warning signs. Like the Hindi word khatra." },
      { id: "safety-watch-out", english: "Watch out! / Be careful!", arabic: "انتبه", latin: "intabih", telugu: "ఇంతబిహ్", hindi: "इंतबिह", note: "Also on warning signs." },
      { id: "safety-stop", english: "Stop! / Enough!", arabic: "بس", latin: "bas", telugu: "బస్", hindi: "बस", note: "Same as the Hindi bas." },
      { id: "safety-stop-machine", english: "Stop the machine", arabic: "وقف المكينة", latin: "waggif al-makeena", telugu: "వగ్గిఫ్ అల్-మకీనా", hindi: "वग्गिफ़ अल-मकीना", note: "Gulf form. Formal Arabic: awqif al-aala." },
      { id: "safety-fire", english: "Fire!", arabic: "حريق", latin: "hareeq", telugu: "హరీక్", hindi: "हरीक़", note: "Also seen on fire safety signs." },
      { id: "safety-help", english: "Help me!", arabic: "ساعدوني", latin: "saa'idooni", telugu: "సాఇదూనీ", hindi: "साइदूनी", note: "Shout it to the people around you." },
      { id: "safety-hurt", english: "I am hurt", arabic: "أنا مصاب", latin: "ana musaab", telugu: "అనా ముసాబ్", hindi: "अना मुसाब", note: "Said by a man. A woman says ana musaaba." },
      { id: "safety-someone-hurt", english: "Someone is hurt", arabic: "في واحد مصاب", latin: "fee waahid musaab", telugu: "ఫీ వాహిద్ ముసాబ్", hindi: "फ़ी वाहिद मुसाब" },
      { id: "safety-ambulance", english: "Call an ambulance", arabic: "اتصل بالإسعاف", latin: "ittasil bil-is'aaf", telugu: "ఇత్తసిల్ బిల్-ఇస్ఆఫ్", hindi: "इत्तसिल बिल-इसआफ़" },
      { id: "safety-exit", english: "Emergency exit", arabic: "مخرج طوارئ", latin: "makhraj tawaari", telugu: "మఖ్రజ్ తవారి", hindi: "मख़रज तवारी", note: "On signs." },
      { id: "safety-no-entry", english: "No entry", arabic: "ممنوع الدخول", latin: "mamnoo ad-dukhool", telugu: "మమ్నూ అద్-దుఖూల్", hindi: "ममनू अद-दुख़ूल", note: "On signs. Mamnoo means not allowed." },
      { id: "safety-no-smoking", english: "No smoking", arabic: "ممنوع التدخين", latin: "mamnoo at-tadkheen", telugu: "మమ్నూ అత్-తద్ఖీన్", hindi: "ममनू अत-तदख़ीन", note: "On signs." },
    ],
  },
  {
    id: "greetings",
    title: "Greetings and polite words",
    intro: "A greeting and a thank-you go a long way.",
    phrases: [
      { id: "greet-hello", english: "Hello (the usual greeting)", arabic: "السلام عليكم", latin: "as-salaamu alaikum", telugu: "అస్సలాము అలైకుం", hindi: "अस्सलामु अलैकुम", note: "Means 'peace be upon you'." },
      { id: "greet-hello-reply", english: "Reply to the greeting", arabic: "وعليكم السلام", latin: "wa alaikum as-salaam", telugu: "వ అలైకుం అస్సలాం", hindi: "व अलैकुम अस्सलाम" },
      { id: "greet-marhaba", english: "Hello (informal)", arabic: "مرحبا", latin: "marhaba", telugu: "మర్హబా", hindi: "मरहबा" },
      { id: "greet-morning", english: "Good morning", arabic: "صباح الخير", latin: "sabaah al-khair", telugu: "సబాహ్ అల్-ఖైర్", hindi: "सबाह अल-ख़ैर" },
      { id: "greet-how", english: "How are you? (to a man)", arabic: "كيف حالك؟", latin: "kaif haalak?", telugu: "కైఫ్ హాలక్?", hindi: "कैफ़ हालक?", note: "To a woman: kaif haalik. You will also hear shlonak." },
      { id: "greet-fine", english: "I am fine, thank God", arabic: "بخير، الحمد لله", latin: "bikhair, al-hamdu lillaah", telugu: "బిఖైర్, అల్-హమ్దు లిల్లాహ్", hindi: "बिख़ैर, अल-हम्दु लिल्लाह" },
      { id: "greet-thanks", english: "Thank you", arabic: "شكرا", latin: "shukran", telugu: "షుక్రన్", hindi: "शुक्रन" },
      { id: "greet-welcome", english: "You are welcome (reply to thank you)", arabic: "عفوا", latin: "afwan", telugu: "అఫ్వన్", hindi: "अफ़्वन" },
      { id: "greet-please", english: "Please / excuse me (to a man)", arabic: "لو سمحت", latin: "law samaht", telugu: "లౌ సమహ్త్", hindi: "लौ समह्त", note: "To a woman: law samahti." },
      { id: "greet-bye", english: "Goodbye", arabic: "مع السلامة", latin: "ma'as-salaama", telugu: "మఅస్సలామా", hindi: "मअस्सलामा" },
      { id: "greet-name", english: "My name is ...", arabic: "اسمي ...", latin: "ismi ...", telugu: "ఇస్మీ ...", hindi: "इस्मी ..." },
    ],
  },
  {
    id: "work",
    title: "At work",
    intro: "Words you will hear from supervisors and co-workers, and how to ask them to say it again.",
    phrases: [
      { id: "work-come", english: "Come here", arabic: "تعال هنا", latin: "ta'aal hina", telugu: "తఆల్ హినా", hindi: "तआल हिना" },
      { id: "work-go", english: "Go", arabic: "روح", latin: "rooh", telugu: "రూహ్", hindi: "रूह", note: "Gulf form. Formal Arabic: idhhab." },
      { id: "work-wait", english: "Wait", arabic: "انتظر", latin: "intadhir", telugu: "ఇంతదిర్", hindi: "इंतदिर" },
      { id: "work-slowly", english: "Slowly", arabic: "شوي شوي", latin: "shway shway", telugu: "ష్వయ్ ష్వయ్", hindi: "श्वय श्वय", note: "Shway on its own means 'a little'. Formal Arabic: bi-but'." },
      { id: "work-quickly", english: "Quickly", arabic: "بسرعة", latin: "bi-sur'a", telugu: "బిసుర్ఆ", hindi: "बिसुरआ" },
      { id: "work-yalla", english: "Come on / let's go", arabic: "يلا", latin: "yalla", telugu: "యల్లా", hindi: "यल्ला" },
      { id: "work-finished", english: "Finished / done", arabic: "خلاص", latin: "khalaas", telugu: "ఖలాస్", hindi: "ख़लास", note: "Also means 'that is enough'." },
      { id: "work-again", english: "Again / one more time", arabic: "مرة ثانية", latin: "marra thaanya", telugu: "మర్రా థానియా", hindi: "मर्रा थानिया" },
      { id: "work-understand", english: "I understand", arabic: "فاهم", latin: "faahim", telugu: "ఫాహిం", hindi: "फ़ाहिम", note: "Said by a man. A woman says faahma." },
      { id: "work-not-understand", english: "I did not understand", arabic: "ما فهمت", latin: "ma fahimt", telugu: "మా ఫహిమ్త్", hindi: "मा फ़हिम्त" },
      { id: "work-no-arabic", english: "I do not understand Arabic", arabic: "ما أفهم عربي", latin: "ma afham arabi", telugu: "మా అఫ్హం అరబీ", hindi: "मा अफ़हम अरबी" },
      { id: "work-speak-slowly", english: "Please speak slowly", arabic: "تكلم شوي شوي لو سمحت", latin: "takallam shway shway, law samaht", telugu: "తకల్లం ష్వయ్ ష్వయ్, లౌ సమహ్త్", hindi: "तकल्लम श्वय श्वय, लौ समह्त" },
      { id: "work-repeat", english: "Can you say that again?", arabic: "ممكن تعيد؟", latin: "mumkin t'eed?", telugu: "ముమ్కిన్ తఈద్?", hindi: "मुमकिन तईद?" },
      { id: "work-english", english: "Do you speak English? (to a man)", arabic: "تتكلم إنجليزي؟", latin: "titkallam ingleezi?", telugu: "తిత్కల్లం ఇంగ్లీజీ?", hindi: "तितकल्लम इंग्लीज़ी?", note: "To a woman: titkallameen ingleezi?" },
      { id: "work-supervisor", english: "Where is the supervisor?", arabic: "وين المشرف؟", latin: "wain al-mushrif?", telugu: "వైన్ అల్-ముష్రిఫ్?", hindi: "वैन अल-मुश्रिफ़?", note: "Wain is the Gulf word for 'where'. Formal Arabic: ayna." },
    ],
  },
  {
    id: "health",
    title: "Health",
    intro: "For the clinic and the pharmacy, or to tell someone you are not well.",
    phrases: [
      { id: "health-sick", english: "I am sick", arabic: "أنا مريض", latin: "ana mareedh", telugu: "అనా మరీద్", hindi: "अना मरीद", note: "Said by a man. A woman says ana mareedha." },
      { id: "health-doctor", english: "I need a doctor", arabic: "أبغى دكتور", latin: "abgha daktoor", telugu: "అబ్గా దక్తూర్", hindi: "अबग़ा दक्तूर", note: "Abgha is the Gulf word for 'I want'. Formal Arabic: ahtaaj tabeeb." },
      { id: "health-hurts", english: "It hurts here", arabic: "يعورني هنا", latin: "yi'awwirni hina", telugu: "యిఅవ్విర్నీ హినా", hindi: "यिअव्विरनी हिना", note: "Gulf form. Formal Arabic: yu'limuni huna." },
      { id: "health-fever", english: "I have a fever", arabic: "عندي حرارة", latin: "indi haraara", telugu: "ఇందీ హరారా", hindi: "इंदी हरारा" },
      { id: "health-dizzy", english: "I feel dizzy", arabic: "أحس بدوخة", latin: "ahiss bi-dookha", telugu: "అహిస్ బిదూఖా", hindi: "अहिस बिदूख़ा" },
      { id: "health-water", english: "I need water", arabic: "أبغى ماي", latin: "abgha maay", telugu: "అబ్గా మాయ్", hindi: "अबग़ा माय", note: "Maay is the Gulf word for water. Formal Arabic: maa'." },
      { id: "health-hospital", english: "Hospital", arabic: "مستشفى", latin: "mustashfa", telugu: "ముస్తష్ఫా", hindi: "मुस्तश्फ़ा" },
      { id: "health-pharmacy", english: "Pharmacy", arabic: "صيدلية", latin: "saidaliyya", telugu: "సైదలియ్యా", hindi: "सैदलिय्या" },
    ],
  },
  {
    id: "replies",
    title: "Common replies",
    intro: "Short answers you will hear every day.",
    phrases: [
      { id: "reply-yes", english: "Yes", arabic: "نعم", latin: "na'am", telugu: "నఅం", hindi: "नअम", note: "You will also hear ee and aiwa." },
      { id: "reply-no", english: "No", arabic: "لا", latin: "la", telugu: "లా", hindi: "ला" },
      { id: "reply-maybe", english: "Maybe", arabic: "يمكن", latin: "yimkin", telugu: "యిమ్కిన్", hindi: "यिमकिन" },
      { id: "reply-no-problem", english: "No problem", arabic: "ما في مشكلة", latin: "ma fee mushkila", telugu: "మా ఫీ ముష్కిలా", hindi: "मा फ़ी मुश्किला" },
      { id: "reply-inshallah", english: "God willing", arabic: "إن شاء الله", latin: "insha allaah", telugu: "ఇన్షా అల్లాహ్", hindi: "इंशा अल्लाह", note: "Said about anything in the future." },
      { id: "reply-zain", english: "Good / okay", arabic: "زين", latin: "zain", telugu: "జైన్", hindi: "ज़ैन", note: "Gulf word. Formal Arabic: jayyid." },
      { id: "reply-tamaam", english: "Fine / all right", arabic: "تمام", latin: "tamaam", telugu: "తమాం", hindi: "तमाम" },
      { id: "reply-dont-know", english: "I do not know", arabic: "ما أدري", latin: "ma adri", telugu: "మా అద్రీ", hindi: "मा अद्री", note: "Gulf form. Formal Arabic: la a'rif." },
      { id: "reply-maalesh", english: "Never mind / sorry", arabic: "معليش", latin: "ma'leesh", telugu: "మఅలీష్", hindi: "मअलीश" },
    ],
  },
  {
    id: "numbers",
    title: "Numbers 0 to 10",
    intro: "Arabic has its own digits, shown next to the normal ones. Buses, price tags and forms often use them, sometimes next to normal digits. Like normal digits they are written from left to right, so ١٢ is 12.",
    phrases: [
      { id: "num-0", english: "Zero", arabic: "صفر", latin: "sifr", telugu: "సిఫ్ర్", hindi: "सिफ़्र", digits: { western: "0", eastern: "٠" } },
      { id: "num-1", english: "One", arabic: "واحد", latin: "waahid", telugu: "వాహిద్", hindi: "वाहिद", digits: { western: "1", eastern: "١" } },
      { id: "num-2", english: "Two", arabic: "اثنين", latin: "ithnain", telugu: "ఇథ్నైన్", hindi: "इथ्नैन", digits: { western: "2", eastern: "٢" } },
      { id: "num-3", english: "Three", arabic: "ثلاثة", latin: "thalaatha", telugu: "థలాథా", hindi: "थलाथा", digits: { western: "3", eastern: "٣" } },
      { id: "num-4", english: "Four", arabic: "أربعة", latin: "arba'a", telugu: "అర్బఆ", hindi: "अरबआ", digits: { western: "4", eastern: "٤" } },
      { id: "num-5", english: "Five", arabic: "خمسة", latin: "khamsa", telugu: "ఖంసా", hindi: "ख़मसा", digits: { western: "5", eastern: "٥" } },
      { id: "num-6", english: "Six", arabic: "ستة", latin: "sitta", telugu: "సిత్తా", hindi: "सित्ता", digits: { western: "6", eastern: "٦" } },
      { id: "num-7", english: "Seven", arabic: "سبعة", latin: "sab'a", telugu: "సబ్ఆ", hindi: "सबआ", digits: { western: "7", eastern: "٧" } },
      { id: "num-8", english: "Eight", arabic: "ثمانية", latin: "thamaanya", telugu: "థమానియా", hindi: "थमानिया", digits: { western: "8", eastern: "٨" } },
      { id: "num-9", english: "Nine", arabic: "تسعة", latin: "tis'a", telugu: "తిస్ఆ", hindi: "तिसआ", digits: { western: "9", eastern: "٩" } },
      { id: "num-10", english: "Ten", arabic: "عشرة", latin: "ashara", telugu: "అషరా", hindi: "अशरा", digits: { western: "10", eastern: "١٠" } },
    ],
  },
  {
    id: "time",
    title: "Time and days",
    intro: "For appointments, shifts and days off.",
    phrases: [
      { id: "time-today", english: "Today", arabic: "اليوم", latin: "al-yom", telugu: "అల్-యోం", hindi: "अल-योम" },
      { id: "time-tomorrow", english: "Tomorrow", arabic: "بكرة", latin: "bukra", telugu: "బుక్రా", hindi: "बुकरा", note: "Some Gulf speakers say baachir. Formal Arabic: ghadan." },
      { id: "time-yesterday", english: "Yesterday", arabic: "أمس", latin: "ams", telugu: "అమ్స్", hindi: "अम्स" },
      { id: "time-now", english: "Now", arabic: "الحين", latin: "al-heen", telugu: "అల్-హీన్", hindi: "अल-हीन", note: "Gulf form. Formal Arabic: al-aan." },
      { id: "time-what-time", english: "What time is it?", arabic: "كم الساعة؟", latin: "kam as-saa'a?", telugu: "కం అస్-సాఆ?", hindi: "कम अस-साआ?" },
      { id: "time-saturday", english: "Saturday", arabic: "السبت", latin: "as-sabt", telugu: "అస్-సబ్త్", hindi: "अस-सब्त" },
      { id: "time-sunday", english: "Sunday", arabic: "الأحد", latin: "al-ahad", telugu: "అల్-అహద్", hindi: "अल-अहद" },
      { id: "time-monday", english: "Monday", arabic: "الاثنين", latin: "al-ithnain", telugu: "అల్-ఇథ్నైన్", hindi: "अल-इथ्नैन" },
      { id: "time-tuesday", english: "Tuesday", arabic: "الثلاثاء", latin: "ath-thalaatha", telugu: "అథ్-థలాథా", hindi: "अथ-थलाथा" },
      { id: "time-wednesday", english: "Wednesday", arabic: "الأربعاء", latin: "al-arbi'a", telugu: "అల్-అర్బిఆ", hindi: "अल-अरबिआ" },
      { id: "time-thursday", english: "Thursday", arabic: "الخميس", latin: "al-khamees", telugu: "అల్-ఖమీస్", hindi: "अल-ख़मीस" },
      { id: "time-friday", english: "Friday", arabic: "الجمعة", latin: "al-jum'a", telugu: "అల్-జుమ్ఆ", hindi: "अल-जुमआ" },
    ],
  },
  {
    id: "money",
    title: "Shopping and money",
    intro: "For shops, cash machines and exchange shops.",
    phrases: [
      { id: "money-how-much", english: "How much is this?", arabic: "بكم هذا؟", latin: "bikam haadha?", telugu: "బికం హాదా?", hindi: "बिकम हादा?" },
      { id: "money-expensive", english: "Expensive", arabic: "غالي", latin: "ghaali", telugu: "గాలీ", hindi: "ग़ाली" },
      { id: "money-cheap", english: "Cheap", arabic: "رخيص", latin: "rakhees", telugu: "రఖీస్", hindi: "रख़ीस" },
      { id: "money-money", english: "Money", arabic: "فلوس", latin: "fuloos", telugu: "ఫులూస్", hindi: "फ़ुलूस", note: "Formal Arabic: nuqood." },
      { id: "money-receipt", english: "Bill / receipt", arabic: "فاتورة", latin: "faatoora", telugu: "ఫాతూరా", hindi: "फ़ातूरा" },
      { id: "money-atm", english: "Cash machine (ATM)", arabic: "صراف آلي", latin: "sarraaf aali", telugu: "సర్రాఫ్ ఆలీ", hindi: "सर्राफ़ आली" },
      { id: "money-exchange", english: "Money exchange", arabic: "صرافة", latin: "siraafa", telugu: "సిరాఫా", hindi: "सिराफ़ा", note: "Written on exchange shops." },
      { id: "money-riyal", english: "Riyal: money of Saudi Arabia, Qatar and Oman", arabic: "ريال", latin: "riyaal", telugu: "రియాల్", hindi: "रियाल" },
      { id: "money-dirham", english: "Dirham: money of the UAE", arabic: "درهم", latin: "dirham", telugu: "దిర్హం", hindi: "दिरहम" },
      { id: "money-dinar", english: "Dinar: money of Kuwait and Bahrain", arabic: "دينار", latin: "deenaar", telugu: "దీనార్", hindi: "दीनार" },
    ],
  },
  {
    id: "directions",
    title: "Directions and transport",
    intro: "For taxis, buses and finding your way.",
    phrases: [
      { id: "dir-where", english: "Where is ...?", arabic: "وين ...؟", latin: "wain ...?", telugu: "వైన్ ...?", hindi: "वैन ...?", note: "Gulf form. Formal Arabic: ayna." },
      { id: "dir-right", english: "Right", arabic: "يمين", latin: "yameen", telugu: "యమీన్", hindi: "यमीन" },
      { id: "dir-left", english: "Left", arabic: "يسار", latin: "yasaar", telugu: "యసార్", hindi: "यसार" },
      { id: "dir-straight", english: "Straight on", arabic: "سيدا", latin: "seeda", telugu: "సీదా", hindi: "सीदा", note: "Gulf word that comes from the Hindi seedha." },
      { id: "dir-here", english: "Here", arabic: "هنا", latin: "hina", telugu: "హినా", hindi: "हिना" },
      { id: "dir-near", english: "Near", arabic: "قريب", latin: "qareeb", telugu: "కరీబ్", hindi: "क़रीब", note: "Many Gulf speakers say gareeb." },
      { id: "dir-up", english: "Up", arabic: "فوق", latin: "fog", telugu: "ఫోగ్", hindi: "फ़ोग", note: "Gulf form. Formal Arabic: fawq." },
      { id: "dir-down", english: "Down", arabic: "تحت", latin: "taht", telugu: "తహ్త్", hindi: "तह्त" },
      { id: "dir-stop-here", english: "Stop here (to a driver)", arabic: "وقف هنا", latin: "waggif hina", telugu: "వగ్గిఫ్ హినా", hindi: "वग्गिफ़ हिना", note: "Gulf form. Formal Arabic: qif huna." },
      { id: "dir-bus", english: "Bus", arabic: "باص", latin: "baas", telugu: "బాస్", hindi: "बास", note: "Gulf word. Formal Arabic: haafila." },
      { id: "dir-airport", english: "Airport", arabic: "المطار", latin: "al-mataar", telugu: "అల్-మతార్", hindi: "अल-मतार" },
      { id: "dir-toilet", english: "Where is the toilet?", arabic: "وين الحمام؟", latin: "wain al-hammaam?", telugu: "వైన్ అల్-హమ్మాం?", hindi: "वैन अल-हम्माम?", note: "Signs may say dawraat al-miyaah." },
    ],
  },
  {
    id: "documents",
    title: "Documents and offices",
    intro: "For government offices, the company office and the Indian embassy.",
    phrases: [
      { id: "doc-passport", english: "Passport", arabic: "جواز السفر", latin: "jawaaz as-safar", telugu: "జవాజ్ అస్-సఫర్", hindi: "जवाज़ अस-सफ़र", note: "Often just jawaaz." },
      { id: "doc-visa", english: "Visa", arabic: "فيزا", latin: "feeza", telugu: "ఫీజా", hindi: "फ़ीज़ा", note: "On forms: ta'sheera." },
      { id: "doc-residence", english: "Residence permit", arabic: "إقامة", latin: "iqaama", telugu: "ఇకామా", hindi: "इक़ामा", note: "In Saudi Arabia the residence card is also called iqama." },
      { id: "doc-id-card", english: "ID card", arabic: "بطاقة الهوية", latin: "bitaaqat al-hawiyya", telugu: "బితాకత్ అల్-హవియ్యా", hindi: "बिताक़त अल-हविय्या", note: "In the UAE this is the Emirates ID." },
      { id: "doc-contract", english: "Work contract", arabic: "عقد العمل", latin: "aqd al-amal", telugu: "అక్ద్ అల్-అమల్", hindi: "अक़्द अल-अमल" },
      { id: "doc-salary", english: "Salary", arabic: "راتب", latin: "raatib", telugu: "రాతిబ్", hindi: "रातिब" },
      { id: "doc-sign", english: "Sign here", arabic: "وقع هنا", latin: "waqqi hina", telugu: "వక్కి హినా", hindi: "वक़्क़ि हिना", note: "Never sign a paper you do not understand. Ask for a copy." },
      { id: "doc-copy", english: "Can I have a copy?", arabic: "ممكن نسخة؟", latin: "mumkin nuskha?", telugu: "ముమ్కిన్ నుస్ఖా?", hindi: "मुमकिन नुस्ख़ा?" },
      { id: "doc-medical", english: "Medical test", arabic: "فحص طبي", latin: "fahs tibbi", telugu: "ఫహ్స్ తిబ్బీ", hindi: "फ़ह्स तिब्बी" },
      { id: "doc-embassy", english: "Indian embassy", arabic: "السفارة الهندية", latin: "as-safaara al-hindiyya", telugu: "అస్-సఫారా అల్-హిందియ్యా", hindi: "अस-सफ़ारा अल-हिंदिय्या" },
      { id: "doc-police", english: "Police", arabic: "الشرطة", latin: "ash-shurta", telugu: "అష్-షుర్తా", hindi: "अश-शुर्ता" },
    ],
  },
];

/** Every phrase, in page order. */
export const ARABIC_PHRASES: ArabicPhrase[] = PHRASE_GROUPS.flatMap((g) => g.phrases);

export const ARABIC_FOR_WORK = {
  title: "Arabic for Work: Gulf Phrases in Telugu and Hindi",
  metaDescription: "Useful Arabic for Indian workers in Gulf jobs: safety, work, health, money and office phrases with sound guides in English letters, Telugu and Hindi.",
  h1: "Arabic for work: phrases for your Gulf job",
  intro: [
    "Going to work in the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain? Many supervisors at Gulf work sites use English or Hindi, but a few Arabic words help a lot with local people, signs and offices.",
    "Every phrase has a sound guide in English letters, Telugu and Hindi. Start with the safety words, then print this page or keep it on your phone.",
  ],
  howToRead: [
    "Read the sound guide in the letters you read most easily. The 'Say it' column gives the sound in English letters; the Telugu and Hindi columns give the same sound in Telugu and Hindi letters.",
    "In English letters, long sounds are written twice: aa as in car, ee as in see, oo as in food.",
    "kh is a rough h from the throat, as in the Hindi word khabar, and gh is the sound in ghazal. q is a k from deep in the throat; many Gulf speakers say it as g.",
    "th is said as in think, and dh as in this. An apostrophe (') is a short catch in the throat: if it is hard, just pause.",
    "Some words change when you talk to a man or a woman. This page gives the form for a man; the notes give the form for a woman where it matters.",
    "Each Gulf country speaks Arabic a little differently. We give the everyday Gulf word. Formal Arabic (used on signs, forms and the news) sometimes uses a different word: for the main ones, the note gives the formal word.",
    "Say it slowly. If someone does not understand you, show them the Arabic on this page.",
  ],
  closingNote:
    "Arabic changes a little from one Gulf country to another, so you may also hear other words. This page is for everyday talk: for your contract and other papers, ask for a copy in a language you understand. Venkat Sai never charges candidates a placement fee.",
  /** Phrases shown on the card at the top of the page. */
  sampleIds: ["greet-hello", "greet-thanks", "safety-watch-out"],
};
