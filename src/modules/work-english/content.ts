import { ENGLISH_FOR_WORK_PATH } from "@/modules/worker-tools/registry";

/**
 * "English for work" (client-safe, static): English words and short phrases a worker hears on a Gulf site, with the
 * Hindi and Telugu meaning and, for single words, the English sound written in Devanagari and Telugu letters.
 *
 * Content rules: safety first; plain everyday words, not dictionary translations; short phrases; no money amounts,
 * salaries, promises, brand names or "best". Developers wrote the Hindi and Telugu: every meaning waits for a
 * native-speaker check (README, "Owner review"), so the page never says it was checked.
 */

export { ENGLISH_FOR_WORK_PATH };

/** Trades with their own word group, in page order. Every slug is a `TRADES` slug of the seo-landing registry. */
export const WORK_ENGLISH_TRADES = ["welder", "electrician", "plumber", "mason", "carpenter", "driver", "general-helper", "pipe-fitter", "fabricator", "scaffolder", "rigger", "painter-blaster"] as const;
export type TradeSlug = (typeof WORK_ENGLISH_TRADES)[number];

export type WorkWord = {
  /** Stable id, e.g. "safety-helmet". */
  id: string;
  english: string;
  /** Hindi meaning in plain words. */
  hi: string;
  /** Telugu meaning in plain words. */
  te: string;
  /** The English word written in Devanagari letters, so it can be read aloud. */
  sayHi?: string;
  /** The English word written in Telugu letters. */
  sayTe?: string;
  /** Short English note. */
  note?: string;
};

export type WorkWordGroup = {
  /** In-page anchor and i18n key: `group.<id>.title` for the two common groups; trade groups use the trade name. */
  id: string;
  trade?: TradeSlug;
  words: readonly WorkWord[];
};

const SAFETY: WorkWordGroup = {
  id: "safety",
  words: [
    { id: "safety-stop", english: "Stop", hi: "रुको", te: "ఆగు", sayHi: "स्टॉप", sayTe: "స్టాప్" },
    { id: "safety-danger", english: "Danger", hi: "ख़तरा", te: "ప్రమాదం", sayHi: "डेंजर", sayTe: "డేంజర్", note: "On warning signs." },
    { id: "safety-caution", english: "Caution", hi: "सावधान", te: "జాగ్రత్త", sayHi: "कॉशन", sayTe: "కాషన్", note: "On warning signs." },
    { id: "safety-emergency", english: "Emergency", hi: "आपात स्थिति", te: "అత్యవసర పరిస్థితి", sayHi: "इमरजेंसी", sayTe: "ఎమర్జెన్సీ" },
    { id: "safety-fire-exit", english: "Fire exit", hi: "आग लगने पर बाहर निकलने का रास्ता", te: "మంటలు అంటుకుంటే బయటకు వెళ్ళే దారి", sayHi: "फ़ायर एग्ज़िट", sayTe: "ఫైర్ ఎగ్జిట్", note: "On signs." },
    { id: "safety-extinguisher", english: "Fire extinguisher", hi: "आग बुझाने का सिलेंडर", te: "మంటలు ఆర్పే సిలిండర్", sayHi: "फ़ायर एक्सटिंग्विशर", sayTe: "ఫైర్ ఎక్స్‌టింగ్విషర్" },
    { id: "safety-assembly-point", english: "Assembly point", hi: "ख़तरे के समय सब के इकट्ठा होने की जगह", te: "ప్రమాద సమయంలో అందరూ చేరే చోటు", sayHi: "असेंबली पॉइंट", sayTe: "అసెంబ్లీ పాయింట్", note: "On signs." },
    { id: "safety-no-entry", english: "No entry", hi: "अंदर आना मना है", te: "లోపలికి రాకూడదు", sayHi: "नो एंट्री", sayTe: "నో ఎంట్రీ", note: "On signs." },
    { id: "safety-first-aid", english: "First aid", hi: "प्राथमिक उपचार", te: "ప్రథమ చికిత్స", sayHi: "फ़र्स्ट एड", sayTe: "ఫస్ట్ ఎయిడ్" },
    { id: "safety-ppe", english: "PPE (personal protective equipment)", hi: "काम पर पहनने का सुरक्षा का सामान", te: "పనిలో వేసుకునే భద్రతా సామగ్రి", sayHi: "पी पी ई", sayTe: "పి పి ఇ", note: "Helmet, safety shoes, gloves, glasses and the rest." },
    { id: "safety-helmet", english: "Safety helmet", hi: "सिर की सुरक्षा टोपी", te: "తలకు భద్రతా టోపీ", sayHi: "सेफ़्टी हेलमेट", sayTe: "సేఫ్టీ హెల్మెట్" },
    { id: "safety-shoes", english: "Safety shoes", hi: "सुरक्षा जूते", te: "భద్రతా బూట్లు", sayHi: "सेफ़्टी शूज़", sayTe: "సేఫ్టీ షూస్" },
    { id: "safety-gloves", english: "Gloves", hi: "दस्ताने", te: "చేతి తొడుగులు", sayHi: "ग्लव्स", sayTe: "గ్లవ్స్" },
    { id: "safety-glasses", english: "Safety glasses", hi: "आँखों की सुरक्षा का चश्मा", te: "కళ్లకు భద్రతా అద్దాలు", sayHi: "सेफ़्टी ग्लासेज़", sayTe: "సేఫ్టీ గ్లాసెస్" },
    { id: "safety-harness", english: "Safety harness", hi: "ऊँचाई पर बाँधने की सुरक्षा बेल्ट", te: "ఎత్తులో కట్టుకునే భద్రతా బెల్ట్", sayHi: "सेफ़्टी हार्नेस", sayTe: "సేఫ్టీ హార్నెస్", note: "For work at height." },
    { id: "safety-wear-helmet", english: "Wear your helmet.", hi: "अपना हेलमेट पहनो।", te: "మీ హెల్మెట్ పెట్టుకోండి." },
    { id: "safety-hurt", english: "I am hurt. Please help me.", hi: "मुझे चोट लगी है। कृपया मेरी मदद करो।", te: "నాకు దెబ్బ తగిలింది. దయచేసి సహాయం చేయండి." },
  ],
};

const EVERY_DAY: WorkWordGroup = {
  id: "every-day",
  words: [
    { id: "day-site-office", english: "Site office", hi: "साइट पर काम का दफ़्तर", te: "సైట్‌లో పని ఆఫీసు", sayHi: "साइट ऑफ़िस", sayTe: "సైట్ ఆఫీస్" },
    { id: "day-supervisor", english: "Supervisor", hi: "काम देखने वाला अधिकारी", te: "పని చూసే అధికారి", sayHi: "सुपरवाइज़र", sayTe: "సూపర్‌వైజర్" },
    { id: "day-foreman", english: "Foreman", hi: "कामगारों की टोली का मुखिया", te: "కార్మికుల గుంపు నాయకుడు (మేస్త్రీ)", sayHi: "फ़ोरमैन", sayTe: "ఫోర్‌మన్" },
    { id: "day-shift", english: "Shift", hi: "काम की पाली", te: "పని వేళ", sayHi: "शिफ़्ट", sayTe: "షిఫ్ట్", note: "Day shift, night shift." },
    { id: "day-overtime", english: "Overtime", hi: "तय घंटों से ज़्यादा किया गया काम", te: "నిర్ణీత గంటల కంటే ఎక్కువ చేసిన పని", sayHi: "ओवरटाइम", sayTe: "ఓవర్‌టైమ్" },
    { id: "day-break", english: "Break", hi: "आराम का समय", te: "విరామం", sayHi: "ब्रेक", sayTe: "బ్రేక్", note: "Tea break, lunch break." },
    { id: "day-salary-slip", english: "Salary slip", hi: "वेतन की पर्ची", te: "జీతం చీటీ", sayHi: "सैलरी स्लिप", sayTe: "శాలరీ స్లిప్" },
    { id: "day-leave", english: "Leave", hi: "छुट्टी", te: "సెలవు", sayHi: "लीव", sayTe: "లీవ్" },
    { id: "day-day-off", english: "Day off", hi: "छुट्टी का दिन", te: "సెలవు రోజు", sayHi: "डे ऑफ़", sayTe: "డే ఆఫ్" },
    { id: "day-accommodation", english: "Accommodation (camp)", hi: "रहने की जगह (कैंप)", te: "ఉండే చోటు (క్యాంప్)", sayHi: "अकॉमोडेशन", sayTe: "అకామడేషన్" },
    { id: "day-id-card", english: "ID card", hi: "पहचान पत्र", te: "గుర్తింపు కార్డు", sayHi: "आई डी कार्ड", sayTe: "ఐ డి కార్డ్" },
    { id: "day-contract", english: "Contract", hi: "काम का लिखित समझौता", te: "పని గురించి రాసుకున్న ఒప్పందం", sayHi: "कॉन्ट्रैक्ट", sayTe: "కాంట్రాక్ట్" },
    { id: "day-not-understand", english: "I do not understand. Please say it again.", hi: "मुझे समझ नहीं आया। कृपया फिर से बोलिए।", te: "నాకు అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి." },
    { id: "day-slowly", english: "Please speak slowly.", hi: "कृपया धीरे बोलिए।", te: "దయచేసి నెమ్మదిగా మాట్లాడండి." },
    { id: "day-shift-start", english: "What time does the shift start?", hi: "शिफ़्ट कितने बजे शुरू होती है?", te: "షిఫ్ట్ ఎన్ని గంటలకు మొదలవుతుంది?" },
    { id: "day-finished", english: "I have finished the work.", hi: "मैंने काम पूरा कर लिया है।", te: "నేను పని పూర్తి చేశాను." },
    { id: "day-not-well", english: "I am not feeling well.", hi: "मेरी तबीयत ठीक नहीं है।", te: "నాకు ఒంట్లో బాగాలేదు." },
  ],
};

const TRADE_GROUPS: readonly WorkWordGroup[] = [
  {
    id: "welder",
    trade: "welder",
    words: [
      { id: "welder-machine", english: "Welding machine", hi: "धातु जोड़ने की मशीन", te: "లోహాన్ని అతికించే యంత్రం", sayHi: "वेल्डिंग मशीन", sayTe: "వెల్డింగ్ మెషిన్" },
      { id: "welder-electrode", english: "Electrode (welding rod)", hi: "वेल्डिंग की छड़", te: "వెల్డింగ్ కడ్డీ", sayHi: "इलेक्ट्रोड", sayTe: "ఎలక్ట్రోడ్" },
      { id: "welder-helmet", english: "Welding helmet", hi: "वेल्डिंग में चेहरा ढकने वाली ढाल", te: "వెల్డింగ్‌లో ముఖాన్ని కాపాడే కవచం", sayHi: "वेल्डिंग हेलमेट", sayTe: "వెల్డింగ్ హెల్మెట్" },
      { id: "welder-grinder", english: "Grinder", hi: "घिसाई की मशीन", te: "అరగదీసే యంత్రం", sayHi: "ग्राइंडर", sayTe: "గ్రైండర్" },
      { id: "welder-gas-cylinder", english: "Gas cylinder", hi: "गैस की टंकी", te: "గ్యాస్ బండ", sayHi: "गैस सिलेंडर", sayTe: "గ్యాస్ సిలిండర్" },
      { id: "welder-joint", english: "Joint", hi: "जोड़", te: "అతుకు", sayHi: "जॉइंट", sayTe: "జాయింట్" },
      { id: "welder-plate", english: "Steel plate", hi: "स्टील की चादर", te: "స్టీల్ రేకు", sayHi: "स्टील प्लेट", sayTe: "స్టీల్ ప్లేట్" },
      { id: "welder-tack", english: "Tack weld", hi: "पूरी वेल्डिंग से पहले लगाया छोटा जोड़", te: "పూర్తి వెల్డింగ్‌కు ముందు వేసే చిన్న అతుకు", sayHi: "टैक वेल्ड", sayTe: "టాక్ వెల్డ్" },
      { id: "welder-position", english: "Welding position (1G, 2G, 3G, 6G)", hi: "वेल्डिंग करने की दिशा और स्थिति", te: "వెల్డింగ్ చేసే దిశ, స్థితి", sayHi: "वेल्डिंग पोज़िशन", sayTe: "వెల్డింగ్ పొజిషన్", note: "Your trade test names the position." },
      { id: "welder-crack", english: "Crack", hi: "दरार", te: "పగులు", sayHi: "क्रैक", sayTe: "క్రాక్" },
      { id: "welder-sparks", english: "Sparks", hi: "चिंगारियाँ", te: "నిప్పు రవ్వలు", sayHi: "स्पार्क्स", sayTe: "స్పార్క్స్" },
      { id: "welder-clean-joint", english: "Clean the joint before welding.", hi: "वेल्डिंग से पहले जोड़ साफ़ करो।", te: "వెల్డింగ్‌కు ముందు అతుకును శుభ్రం చేయండి." },
    ],
  },
  {
    id: "electrician",
    trade: "electrician",
    words: [
      { id: "electrician-wire", english: "Wire", hi: "तार", te: "తీగ", sayHi: "वायर", sayTe: "వైర్" },
      { id: "electrician-cable", english: "Cable", hi: "मोटा तार", te: "మందపాటి తీగ", sayHi: "केबल", sayTe: "కేబుల్" },
      { id: "electrician-switch", english: "Switch", hi: "बिजली चालू या बंद करने का बटन", te: "కరెంట్ వేసే లేదా ఆపే మీట", sayHi: "स्विच", sayTe: "స్విచ్" },
      { id: "electrician-socket", english: "Socket", hi: "प्लग लगाने की जगह", te: "ప్లగ్ పెట్టే చోటు", sayHi: "सॉकेट", sayTe: "సాకెట్" },
      { id: "electrician-breaker", english: "Circuit breaker", hi: "ज़्यादा करंट पर बिजली अपने आप काटने वाला स्विच", te: "ఎక్కువ కరెంట్ వస్తే తనంతట తానే ఆపే స్విచ్", sayHi: "सर्किट ब्रेकर", sayTe: "సర్క్యూట్ బ్రేకర్" },
      { id: "electrician-db", english: "Distribution board (DB)", hi: "बिजली का मुख्य बोर्ड", te: "కరెంట్ ప్రధాన బోర్డు", sayHi: "डिस्ट्रिब्यूशन बोर्ड", sayTe: "డిస్ట్రిబ్యూషన్ బోర్డ్" },
      { id: "electrician-earthing", english: "Earthing", hi: "ज़मीन से जोड़ा गया सुरक्षा तार", te: "భూమికి కలిపిన భద్రతా తీగ", sayHi: "अर्थिंग", sayTe: "ఎర్తింగ్" },
      { id: "electrician-live", english: "Live wire", hi: "करंट वाला तार", te: "కరెంట్ ఉన్న తీగ", sayHi: "लाइव वायर", sayTe: "లైవ్ వైర్" },
      { id: "electrician-voltage", english: "Voltage", hi: "बिजली का दबाव", te: "కరెంట్ ఒత్తిడి", sayHi: "वोल्टेज", sayTe: "వోల్టేజ్" },
      { id: "electrician-multimeter", english: "Multimeter", hi: "बिजली नापने का मीटर", te: "కరెంట్ కొలిచే మీటర్", sayHi: "मल्टीमीटर", sayTe: "మల్టీమీటర్" },
      { id: "electrician-conduit", english: "Conduit", hi: "तार डालने की नली", te: "తీగలు వేసే గొట్టం", sayHi: "कंड्यूट", sayTe: "కండ్యూట్" },
      { id: "electrician-tape", english: "Insulation tape", hi: "तार के जोड़ पर लपेटने वाली टेप", te: "తీగ అతుకుపై చుట్టే టేప్", sayHi: "इंसुलेशन टेप", sayTe: "ఇన్సులేషన్ టేప్" },
      { id: "electrician-power-off", english: "Switch off the power first.", hi: "पहले बिजली बंद करो।", te: "ముందు కరెంట్ ఆపండి." },
    ],
  },
  {
    id: "plumber",
    trade: "plumber",
    words: [
      { id: "plumber-pipe", english: "Pipe", hi: "नली", te: "గొట్టం", sayHi: "पाइप", sayTe: "పైప్" },
      { id: "plumber-tap", english: "Tap", hi: "नल", te: "కుళాయి", sayHi: "टैप", sayTe: "ట్యాప్" },
      { id: "plumber-valve", english: "Valve", hi: "पानी खोलने और रोकने का पुर्ज़ा", te: "నీటిని వదిలే, ఆపే భాగం", sayHi: "वाल्व", sayTe: "వాల్వ్" },
      { id: "plumber-leak", english: "Leak", hi: "रिसाव", te: "కారడం", sayHi: "लीक", sayTe: "లీక్" },
      { id: "plumber-drain", english: "Drain", hi: "गंदा पानी निकलने का रास्ता", te: "మురుగు నీరు పోయే దారి", sayHi: "ड्रेन", sayTe: "డ్రెయిన్" },
      { id: "plumber-elbow", english: "Elbow (pipe bend)", hi: "पाइप का मोड़", te: "పైపు మలుపు", sayHi: "एल्बो", sayTe: "ఎల్బో" },
      { id: "plumber-tee", english: "Tee (T-joint)", hi: "तीन तरफ़ जाने वाला जोड़", te: "మూడు వైపులకు వెళ్ళే అతుకు", sayHi: "टी", sayTe: "టీ" },
      { id: "plumber-wrench", english: "Pipe wrench", hi: "पाइप पकड़ने का पाना", te: "పైపు పట్టుకునే పానా", sayHi: "पाइप रेंच", sayTe: "పైప్ రెంచ్" },
      { id: "plumber-thread-tape", english: "Thread seal tape", hi: "चूड़ी पर लपेटने वाली टेप", te: "మర చుట్లపై చుట్టే టేప్", sayHi: "थ्रेड सील टेप", sayTe: "థ్రెడ్ సీల్ టేప్" },
      { id: "plumber-tank", english: "Water tank", hi: "पानी की टंकी", te: "నీళ్ల ట్యాంకు", sayHi: "वॉटर टैंक", sayTe: "వాటర్ ట్యాంక్" },
      { id: "plumber-pressure-test", english: "Pressure test", hi: "दबाव डालकर रिसाव की जाँच", te: "ఒత్తిడితో లీకేజీ పరీక్ష", sayHi: "प्रेशर टेस्ट", sayTe: "ప్రెషర్ టెస్ట్" },
      { id: "plumber-water-off", english: "Turn off the water.", hi: "पानी बंद करो।", te: "నీళ్లు ఆపండి." },
    ],
  },
  {
    id: "mason",
    trade: "mason",
    words: [
      { id: "mason-cement", english: "Cement", hi: "सीमेंट", te: "సిమెంటు", sayHi: "सीमेंट", sayTe: "సిమెంట్" },
      { id: "mason-sand", english: "Sand", hi: "रेत", te: "ఇసుక", sayHi: "सैंड", sayTe: "శాండ్" },
      { id: "mason-brick", english: "Brick", hi: "ईंट", te: "ఇటుక", sayHi: "ब्रिक", sayTe: "బ్రిక్" },
      { id: "mason-block", english: "Concrete block", hi: "सीमेंट का बड़ा ब्लॉक", te: "సిమెంటు పెద్ద ఇటుక", sayHi: "कंक्रीट ब्लॉक", sayTe: "కాంక్రీట్ బ్లాక్" },
      { id: "mason-mortar", english: "Mortar", hi: "गारा (सीमेंट और रेत का मसाला)", te: "గార (సిమెంటు, ఇసుక మిశ్రమం)", sayHi: "मॉर्टार", sayTe: "మార్టర్" },
      { id: "mason-trowel", english: "Trowel", hi: "करनी", te: "తాపీ", sayHi: "ट्रॉवेल", sayTe: "ట్రోవెల్" },
      { id: "mason-plumb-bob", english: "Plumb bob", hi: "साहुल", te: "ఓలంబం", sayHi: "प्लंब बॉब", sayTe: "ప్లంబ్ బాబ్", note: "To check that a wall is straight up." },
      { id: "mason-level", english: "Spirit level", hi: "सतह सीधी है या नहीं, देखने का औज़ार", te: "మట్టం చూసే పరికరం", sayHi: "स्पिरिट लेवल", sayTe: "స్పిరిట్ లెవెల్" },
      { id: "mason-plaster", english: "Plaster", hi: "पलस्तर", te: "గోడ పూత", sayHi: "प्लास्टर", sayTe: "ప్లాస్టర్" },
      { id: "mason-wall", english: "Wall", hi: "दीवार", te: "గోడ", sayHi: "वॉल", sayTe: "వాల్" },
      { id: "mason-tiles", english: "Tiles", hi: "फ़र्श या दीवार पर लगने वाली टाइलें", te: "నేలకు, గోడకు వేసే పలకలు", sayHi: "टाइल्स", sayTe: "టైల్స్" },
      { id: "mason-mix", english: "Mix the cement.", hi: "सीमेंट मिलाओ।", te: "సిమెంటు కలపండి." },
    ],
  },
  {
    id: "carpenter",
    trade: "carpenter",
    words: [
      { id: "carpenter-wood", english: "Wood", hi: "लकड़ी", te: "చెక్క", sayHi: "वुड", sayTe: "వుడ్" },
      { id: "carpenter-plywood", english: "Plywood", hi: "परतों वाली लकड़ी की चादर", te: "పొరల చెక్క రేకు", sayHi: "प्लाईवुड", sayTe: "ప్లైవుడ్" },
      { id: "carpenter-saw", english: "Saw", hi: "आरी", te: "రంపం", sayHi: "सॉ", sayTe: "సా" },
      { id: "carpenter-hammer", english: "Hammer", hi: "हथौड़ा", te: "సుత్తి", sayHi: "हैमर", sayTe: "హ్యామర్" },
      { id: "carpenter-nail", english: "Nail", hi: "कील", te: "మేకు", sayHi: "नेल", sayTe: "నెయిల్" },
      { id: "carpenter-screw", english: "Screw", hi: "पेंच", te: "మర మేకు", sayHi: "स्क्रू", sayTe: "స్క్రూ" },
      { id: "carpenter-chisel", english: "Chisel", hi: "छेनी", te: "ఉలి", sayHi: "चिज़ल", sayTe: "చిజెల్" },
      { id: "carpenter-drill", english: "Drill machine", hi: "छेद करने की मशीन", te: "రంధ్రాలు చేసే యంత్రం", sayHi: "ड्रिल मशीन", sayTe: "డ్రిల్ మెషిన్" },
      { id: "carpenter-tape", english: "Measuring tape", hi: "नापने का फ़ीता", te: "కొలత టేపు", sayHi: "मेज़रिंग टेप", sayTe: "మెజరింగ్ టేప్" },
      { id: "carpenter-shuttering", english: "Shuttering (formwork)", hi: "कंक्रीट ढालने का लकड़ी का साँचा", te: "కాంక్రీట్ పోసే చెక్క అచ్చు", sayHi: "शटरिंग", sayTe: "షట్టరింగ్" },
      { id: "carpenter-dimensions", english: "Length, width, height", hi: "लंबाई, चौड़ाई, ऊँचाई", te: "పొడవు, వెడల్పు, ఎత్తు", sayHi: "लेंथ, विड्थ, हाइट", sayTe: "లెంగ్త్, విడ్త్, హైట్" },
      { id: "carpenter-cut", english: "Cut it to this size.", hi: "इसे इस नाप में काटो।", te: "దీన్ని ఈ కొలతకు కోయండి." },
    ],
  },
  {
    id: "driver",
    trade: "driver",
    words: [
      { id: "driver-licence", english: "Driving licence", hi: "गाड़ी चलाने का लाइसेंस", te: "బండి నడిపే లైసెన్స్", sayHi: "ड्राइविंग लाइसेंस", sayTe: "డ్రైవింగ్ లైసెన్స్" },
      { id: "driver-seat-belt", english: "Seat belt", hi: "सीट की सुरक्षा पेटी", te: "సీటు భద్రతా బెల్టు", sayHi: "सीट बेल्ट", sayTe: "సీట్ బెల్ట్" },
      { id: "driver-brake", english: "Brake", hi: "गाड़ी रोकने का पुर्ज़ा", te: "బండిని ఆపే భాగం", sayHi: "ब्रेक", sayTe: "బ్రేక్" },
      { id: "driver-tyre", english: "Tyre", hi: "पहिये का टायर", te: "చక్రం టైరు", sayHi: "टायर", sayTe: "టైర్" },
      { id: "driver-fuel", english: "Fuel", hi: "ईंधन (डीज़ल या पेट्रोल)", te: "ఇంధనం (డీజిల్ లేదా పెట్రోల్)", sayHi: "फ़्यूल", sayTe: "ఫ్యూయల్" },
      { id: "driver-speed-limit", english: "Speed limit", hi: "रफ़्तार की सीमा", te: "వేగ పరిమితి", sayHi: "स्पीड लिमिट", sayTe: "స్పీడ్ లిమిట్", note: "On road signs." },
      { id: "driver-signal", english: "Traffic signal", hi: "सड़क की लाल-हरी बत्ती", te: "రోడ్డుపై ఎరుపు-పచ్చ లైట్లు", sayHi: "ट्रैफ़िक सिग्नल", sayTe: "ట్రాఫిక్ సిగ్నల్" },
      { id: "driver-reverse", english: "Reverse", hi: "गाड़ी पीछे चलाना", te: "బండిని వెనక్కి నడపడం", sayHi: "रिवर्स", sayTe: "రివర్స్" },
      { id: "driver-load", english: "Load", hi: "गाड़ी में भरा माल", te: "బండిలో నింపిన సరుకు", sayHi: "लोड", sayTe: "లోడ్" },
      { id: "driver-delivery-note", english: "Delivery note", hi: "माल पहुँचाने की पर्ची", te: "సరుకు అందించిన చీటీ", sayHi: "डिलीवरी नोट", sayTe: "డెలివరీ నోట్" },
      { id: "driver-logbook", english: "Vehicle logbook", hi: "गाड़ी की रोज़ की कॉपी", te: "బండి రోజువారీ పుస్తకం", sayHi: "व्हीकल लॉगबुक", sayTe: "వెహికల్ లాగ్‌బుక్" },
      { id: "driver-breakdown", english: "Breakdown", hi: "रास्ते में गाड़ी ख़राब होना", te: "దారిలో బండి చెడిపోవడం", sayHi: "ब्रेकडाउन", sayTe: "బ్రేక్‌డౌన్" },
      { id: "driver-park", english: "Where should I park?", hi: "गाड़ी कहाँ खड़ी करूँ?", te: "బండి ఎక్కడ ఆపాలి?" },
    ],
  },
  {
    id: "general-helper",
    trade: "general-helper",
    words: [
      { id: "helper-material", english: "Material", hi: "काम का सामान", te: "పని సామగ్రి", sayHi: "मटीरियल", sayTe: "మెటీరియల్" },
      { id: "helper-wheelbarrow", english: "Wheelbarrow", hi: "एक पहिये की ठेला गाड़ी", te: "ఒంటి చక్రం తోపుడు బండి", sayHi: "व्हीलबैरो", sayTe: "వీల్‌బారో" },
      { id: "helper-shovel", english: "Shovel", hi: "फावड़ा", te: "పార", sayHi: "शॉवल", sayTe: "షావెల్" },
      { id: "helper-bucket", english: "Bucket", hi: "बाल्टी", te: "బకెట్", sayHi: "बकेट", sayTe: "బకెట్" },
      { id: "helper-ladder", english: "Ladder", hi: "सीढ़ी", te: "నిచ్చెన", sayHi: "लैडर", sayTe: "ల్యాడర్" },
      { id: "helper-rope", english: "Rope", hi: "रस्सी", te: "తాడు", sayHi: "रोप", sayTe: "రోప్" },
      { id: "helper-broom", english: "Broom", hi: "झाड़ू", te: "చీపురు", sayHi: "ब्रूम", sayTe: "బ్రూమ్" },
      { id: "helper-heavy", english: "Heavy", hi: "भारी", te: "బరువైన", sayHi: "हेवी", sayTe: "హెవీ" },
      { id: "helper-carry", english: "Carry", hi: "उठाकर ले जाना", te: "మోసుకెళ్లడం", sayHi: "कैरी", sayTe: "క్యారీ" },
      { id: "helper-lift", english: "Lift", hi: "ऊपर उठाना", te: "పైకి ఎత్తడం", sayHi: "लिफ़्ट", sayTe: "లిఫ్ట్" },
      { id: "helper-bring", english: "Bring that here.", hi: "वह यहाँ लाओ।", te: "అది ఇక్కడికి తీసుకురండి." },
      { id: "helper-clean", english: "Clean this area.", hi: "यह जगह साफ़ करो।", te: "ఈ చోటును శుభ్రం చేయండి." },
    ],
  },
  {
    id: "pipe-fitter",
    trade: "pipe-fitter",
    words: [
      { id: "pipe-fitter-flange", english: "Flange", hi: "पाइप के सिरे का गोल चपटा जोड़", te: "పైపు చివర గుండ్రని చదునైన అతుకు", sayHi: "फ़्लैंज", sayTe: "ఫ్లాంజ్" },
      { id: "pipe-fitter-gasket", english: "Gasket", hi: "दो हिस्सों के बीच रिसाव रोकने वाली परत", te: "రెండు భాగాల మధ్య లీక్ ఆపే పొర", sayHi: "गैस्केट", sayTe: "గ్యాస్కెట్" },
      { id: "pipe-fitter-bolt", english: "Bolt and nut", hi: "पेंच और ढिबरी", te: "బోల్టు, నట్టు", sayHi: "बोल्ट एंड नट", sayTe: "బోల్ట్ అండ్ నట్" },
      { id: "pipe-fitter-spanner", english: "Spanner", hi: "पाना", te: "పానా", sayHi: "स्पैनर", sayTe: "స్పానర్" },
      { id: "pipe-fitter-reducer", english: "Reducer", hi: "बड़े पाइप को छोटे पाइप से जोड़ने वाला हिस्सा", te: "పెద్ద పైపును చిన్న పైపుతో కలిపే భాగం", sayHi: "रिड्यूसर", sayTe: "రిడ్యూసర్" },
      { id: "pipe-fitter-support", english: "Pipe support", hi: "पाइप को थामने वाला सहारा", te: "పైపును పట్టి ఉంచే ఆధారం", sayHi: "पाइप सपोर्ट", sayTe: "పైప్ సపోర్ట్" },
      { id: "pipe-fitter-spool", english: "Spool", hi: "पहले से जोड़कर तैयार पाइप का टुकड़ा", te: "ముందే జోడించి తయారైన పైపు ముక్క", sayHi: "स्पूल", sayTe: "స్పూల్" },
      { id: "pipe-fitter-isometric", english: "Isometric drawing", hi: "पाइप लाइन का नक़्शा", te: "పైపు లైన్ నక్షా", sayHi: "आइसोमेट्रिक ड्रॉइंग", sayTe: "ఐసోమెట్రిక్ డ్రాయింగ్" },
      { id: "pipe-fitter-alignment", english: "Alignment", hi: "दोनों हिस्से एक सीध में मिलाना", te: "రెండు భాగాలను ఒకే వరుసలో కలపడం", sayHi: "अलाइनमेंट", sayTe: "అలైన్‌మెంట్" },
      { id: "pipe-fitter-diameter", english: "Diameter", hi: "व्यास (गोलाई की चौड़ाई)", te: "వ్యాసం", sayHi: "डायमीटर", sayTe: "డయామీటర్" },
    ],
  },
  {
    id: "fabricator",
    trade: "fabricator",
    words: [
      { id: "fabricator-drawing", english: "Drawing", hi: "काम का नक़्शा", te: "పని నక్షా", sayHi: "ड्रॉइंग", sayTe: "డ్రాయింగ్" },
      { id: "fabricator-marking", english: "Marking", hi: "काटने से पहले निशान लगाना", te: "కోసే ముందు గుర్తు పెట్టడం", sayHi: "मार्किंग", sayTe: "మార్కింగ్" },
      { id: "fabricator-gas-cutting", english: "Gas cutting", hi: "गैस की लौ से धातु काटना", te: "గ్యాస్ మంటతో లోహం కోయడం", sayHi: "गैस कटिंग", sayTe: "గ్యాస్ కటింగ్" },
      { id: "fabricator-beam", english: "Beam", hi: "लोहे का गर्डर", te: "ఇనుప దూలం", sayHi: "बीम", sayTe: "బీమ్" },
      { id: "fabricator-angle", english: "Angle (L-shaped steel)", hi: "L आकार का लोहा", te: "L ఆకారపు ఇనుము", sayHi: "एंगल", sayTe: "యాంగిల్" },
      { id: "fabricator-channel", english: "Channel (U-shaped steel)", hi: "U आकार का लोहा", te: "U ఆకారపు ఇనుము", sayHi: "चैनल", sayTe: "ఛానల్" },
      { id: "fabricator-thickness", english: "Thickness", hi: "मोटाई", te: "మందం", sayHi: "थिकनेस", sayTe: "థిక్‌నెస్" },
      { id: "fabricator-bending", english: "Bending", hi: "मोड़ना", te: "వంచడం", sayHi: "बेंडिंग", sayTe: "బెండింగ్" },
      { id: "fabricator-square", english: "Try square", hi: "समकोण जाँचने का औज़ार", te: "లంబ కోణం చూసే పరికరం", sayHi: "ट्राई स्क्वायर", sayTe: "ట్రై స్క్వేర్" },
      { id: "fabricator-tolerance", english: "Tolerance", hi: "नाप में मानी जाने वाली छोटी छूट", te: "కొలతలో ఒప్పుకునే చిన్న తేడా", sayHi: "टॉलरेंस", sayTe: "టాలరెన్స్" },
    ],
  },
  {
    id: "scaffolder",
    trade: "scaffolder",
    words: [
      { id: "scaffolder-scaffolding", english: "Scaffolding", hi: "पाड़ (मचान)", te: "పరంజా", sayHi: "स्कैफ़ोल्डिंग", sayTe: "స్కాఫోల్డింగ్" },
      { id: "scaffolder-tube", english: "Tube", hi: "पाड़ का पाइप", te: "పరంజా పైపు", sayHi: "ट्यूब", sayTe: "ట్యూబ్" },
      { id: "scaffolder-clamp", english: "Clamp (coupler)", hi: "दो पाइप जोड़ने वाला कसाव", te: "రెండు పైపులను కలిపి బిగించే భాగం", sayHi: "क्लैंप", sayTe: "క్లాంప్" },
      { id: "scaffolder-base-plate", english: "Base plate", hi: "पाड़ के नीचे की प्लेट", te: "పరంజా అడుగు ప్లేటు", sayHi: "बेस प्लेट", sayTe: "బేస్ ప్లేట్" },
      { id: "scaffolder-platform", english: "Working platform", hi: "ऊपर काम करने का तख़्ता", te: "పైన పని చేసే వేదిక", sayHi: "वर्किंग प्लेटफ़ॉर्म", sayTe: "వర్కింగ్ ప్లాట్‌ఫామ్" },
      { id: "scaffolder-guard-rail", english: "Guard rail", hi: "गिरने से बचाने वाली रेलिंग", te: "పడిపోకుండా కాపాడే కంచె", sayHi: "गार्ड रेल", sayTe: "గార్డ్ రెయిల్" },
      { id: "scaffolder-toe-board", english: "Toe board", hi: "सामान नीचे गिरने से रोकने वाला किनारे का तख़्ता", te: "సామాను కింద పడకుండా ఆపే అంచు పలక", sayHi: "टो बोर्ड", sayTe: "టో బోర్డ్" },
      { id: "scaffolder-tag", english: "Scaffold tag", hi: "पाड़ की जाँच बताने वाला टैग", te: "పరంజా తనిఖీ గురించి చెప్పే ట్యాగ్", sayHi: "स्कैफ़ोल्ड टैग", sayTe: "స్కాఫోల్డ్ ట్యాగ్", note: "Read the tag before you climb. Ask your supervisor what each tag means on your site." },
      { id: "scaffolder-height", english: "Work at height", hi: "ऊँचाई पर काम", te: "ఎత్తులో పని", sayHi: "वर्क एट हाइट", sayTe: "వర్క్ ఎట్ హైట్" },
      { id: "scaffolder-do-not-climb", english: "Do not climb.", hi: "ऊपर मत चढ़ो।", te: "పైకి ఎక్కవద్దు." },
    ],
  },
  {
    id: "rigger",
    trade: "rigger",
    words: [
      { id: "rigger-crane", english: "Crane", hi: "भारी सामान उठाने की मशीन", te: "బరువులు ఎత్తే యంత్రం", sayHi: "क्रेन", sayTe: "క్రేన్" },
      { id: "rigger-hook", english: "Hook", hi: "कुंडा", te: "కొక్కెం", sayHi: "हुक", sayTe: "హుక్" },
      { id: "rigger-sling", english: "Sling", hi: "भार बाँधकर उठाने का पट्टा", te: "బరువును కట్టి ఎత్తే పట్టీ", sayHi: "स्लिंग", sayTe: "స్లింగ్" },
      { id: "rigger-shackle", english: "Shackle", hi: "U आकार का लोहे का जोड़ने वाला कड़ा", te: "U ఆకారపు ఇనుప కడియం", sayHi: "शैकल", sayTe: "షాకిల్" },
      { id: "rigger-tag-line", english: "Tag line", hi: "लटके भार को सँभालने की रस्सी", te: "వేలాడే బరువును అదుపు చేసే తాడు", sayHi: "टैग लाइन", sayTe: "ట్యాగ్ లైన్" },
      { id: "rigger-signalman", english: "Signalman", hi: "क्रेन चलाने वाले को इशारे देने वाला", te: "క్రేన్ నడిపేవారికి సైగలు చేసే వ్యక్తి", sayHi: "सिग्नलमैन", sayTe: "సిగ్నల్‌మన్" },
      { id: "rigger-hand-signals", english: "Hand signals", hi: "हाथ के इशारे", te: "చేతి సైగలు", sayHi: "हैंड सिग्नल्स", sayTe: "హ్యాండ్ సిగ్నల్స్" },
      { id: "rigger-swl", english: "Safe working load (SWL)", hi: "सुरक्षित रूप से उठाया जा सकने वाला सबसे ज़्यादा भार", te: "సురక్షితంగా ఎత్తగలిగే గరిష్ఠ బరువు", sayHi: "सेफ़ वर्किंग लोड", sayTe: "సేఫ్ వర్కింగ్ లోడ్", note: "Written on slings, shackles and hooks." },
      { id: "rigger-lift-slowly", english: "Lift up slowly.", hi: "धीरे-धीरे ऊपर उठाओ।", te: "నెమ్మదిగా పైకి ఎత్తండి." },
      { id: "rigger-lower", english: "Lower it down.", hi: "नीचे उतारो।", te: "కిందికి దించండి." },
      { id: "rigger-stand-clear", english: "Stand clear of the load.", hi: "लटके भार से दूर रहो।", te: "వేలాడే బరువుకు దూరంగా ఉండండి." },
    ],
  },
  {
    id: "painter-blaster",
    trade: "painter-blaster",
    words: [
      { id: "painter-paint", english: "Paint", hi: "रंग", te: "రంగు", sayHi: "पेंट", sayTe: "పెయింట్" },
      { id: "painter-primer", english: "Primer", hi: "रंग से पहले लगने वाली पहली परत", te: "రంగుకు ముందు వేసే మొదటి పూత", sayHi: "प्राइमर", sayTe: "ప్రైమర్" },
      { id: "painter-coat", english: "Coat", hi: "रंग की परत", te: "రంగు పూత", sayHi: "कोट", sayTe: "కోట్" },
      { id: "painter-brush", english: "Brush", hi: "रंग लगाने की कूची", te: "రంగు వేసే కుంచె", sayHi: "ब्रश", sayTe: "బ్రష్" },
      { id: "painter-roller", english: "Roller", hi: "रंग लगाने का बेलन", te: "రంగు వేసే రోలరు", sayHi: "रोलर", sayTe: "రోలర్" },
      { id: "painter-spray-gun", english: "Spray gun", hi: "रंग छिड़कने की बंदूक", te: "రంగు చల్లే తుపాకీ", sayHi: "स्प्रे गन", sayTe: "స్ప్రే గన్" },
      { id: "painter-thinner", english: "Thinner", hi: "रंग पतला करने का घोल", te: "రంగును పలుచన చేసే ద్రవం", sayHi: "थिनर", sayTe: "థిన్నర్" },
      { id: "painter-rust", english: "Rust", hi: "ज़ंग", te: "తుప్పు", sayHi: "रस्ट", sayTe: "రస్ట్" },
      { id: "painter-surface", english: "Surface", hi: "सतह", te: "ఉపరితలం", sayHi: "सरफ़ेस", sayTe: "సర్ఫేస్" },
      { id: "painter-blasting", english: "Blasting", hi: "रेत या दाने तेज़ी से मारकर सतह साफ़ करना", te: "ఇసుక లేదా రేణువులు వేగంగా కొట్టి ఉపరితలం శుభ్రం చేయడం", sayHi: "ब्लास्टिंग", sayTe: "బ్లాస్టింగ్" },
      { id: "painter-dft", english: "Dry film thickness (DFT)", hi: "सूखे रंग की परत की मोटाई", te: "ఎండిన రంగు పొర మందం", sayHi: "ड्राई फ़िल्म थिकनेस", sayTe: "డ్రై ఫిల్మ్ థిక్‌నెస్" },
      { id: "painter-respirator", english: "Respirator", hi: "साँस लेने का सुरक्षा मास्क", te: "శ్వాస తీసుకునే భద్రతా మాస్క్", sayHi: "रेस्पिरेटर", sayTe: "రెస్పిరేటర్" },
    ],
  },
];

/** Safety first, then every day at work, then one group per trade. */
export const WORK_WORD_GROUPS: readonly WorkWordGroup[] = [SAFETY, EVERY_DAY, ...TRADE_GROUPS];

export function isWorkEnglishTrade(value: unknown): value is TradeSlug {
  return typeof value === "string" && (WORK_ENGLISH_TRADES as readonly string[]).includes(value);
}

/** The groups to show: one trade plus the two common groups (for printing one trade), else every group. */
export function groupsFor(trade: TradeSlug | null): readonly WorkWordGroup[] {
  return trade ? WORK_WORD_GROUPS.filter((g) => !g.trade || g.trade === trade) : WORK_WORD_GROUPS;
}
