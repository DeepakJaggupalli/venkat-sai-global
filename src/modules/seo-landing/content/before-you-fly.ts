import type { ContentSection, FaqItem, Source } from "../types";

/**
 * "Before you fly" checklist for workers going to a job in the Gulf (and their families). Same content rules as the
 * landing pages: plain English, no promises, every legal or process statement with an official source.
 * Country-specific parts (documents, medical, help, rights) come from the reviewed country pages.
 */

export const BEFORE_YOU_FLY_PATH = "/before-you-fly";

const S = {
  emigrate: { label: "eMigrate (Ministry of External Affairs)", url: "https://emigrate.gov.in" },
  madad: { label: "MADAD (Ministry of External Affairs)", url: "https://madad.gov.in" },
  cyber: { label: "National Cyber Crime Reporting Portal", url: "https://cybercrime.gov.in" },
  pbby: { label: "Pravasi Bharatiya Bima Yojana (Ministry of External Affairs)", url: "https://www.mea.gov.in/pbby.htm" },
  pdot: { label: "Pre-Departure Orientation Training (Ministry of Skill Development and Entrepreneurship)", url: "https://msde.gov.in/schemes-initiatives/schemes-initiatives-through-nsdc/pre-departure-orientation-training-pdot-" },
  pbsk: { label: "Pravasi Bharatiya Sahayata Kendra (Ministry of External Affairs)", url: "https://www.mea.gov.in/owrc-and-pbsk" },
} satisfies Record<string, Source>;

/** Official sources, reused by the People Portal travel checklist (src/modules/travel-documents/sources.ts). */
export const BEFORE_YOU_FLY_SOURCES = S;

export type HelpLine = { name: string; lines: string[]; source: Source };

export const BEFORE_YOU_FLY = {
  title: "Before You Fly: Gulf Job Checklist",
  metaDescription: "Checklist for workers going to a Gulf job: documents, medical, emigration clearance, insurance, and who to call for help in India and abroad.",
  h1: "Before you fly: a checklist for your job abroad",
  intro: [
    "Going to the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain for work? Go through this list with your family before you travel. Print it, or keep it on your phone.",
  ],
  reviewedOn: "2026-12-03",
  steps: [
    {
      heading: "1. Before you say yes to a job",
      paragraphs: ["Most problems start before the worker leaves India. A few checks protect you and your family."],
      bullets: [
        "Get the offer letter in writing: salary, working hours, food, accommodation, transport and contract length.",
        "Never pay anyone for a job, a visa or an offer letter. Venkat Sai never charges candidates a placement fee.",
        "Travel only on an employment visa, never on a tourist or visit visa to look for work.",
        "Check that the recruiting agent is registered on eMigrate before you hand over any document.",
        "Report fraud on MADAD or the National Cyber Crime Reporting Portal.",
      ],
      sources: [S.emigrate, S.madad, S.cyber],
    },
    {
      heading: "2. Documents to keep ready",
      paragraphs: ["Employers and the authorities usually ask for:"],
      bullets: [
        "A passport with enough validity (employers usually ask for at least six months)",
        "Passport-size photos with a white background",
        "Your trade certificates and experience letters (some employers ask for attested certificates)",
        "The signed offer letter",
        "Emigration clearance if your passport is ECR",
      ],
      sources: [S.emigrate],
    },
    {
      heading: "3. Medical test",
      paragraphs: [
        "Every Gulf country asks for a medical test, but where it happens differs: for some countries it is done in India before the visa, for others after you arrive. Your country's details are further down this page. Go only to the centre named in your appointment.",
      ],
    },
    {
      heading: "4. Emigration clearance and insurance (ECR passports)",
      paragraphs: [
        "If your passport is ECR (Emigration Check Required), you need emigration clearance on eMigrate before you leave India for a job in the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain.",
        "The Pravasi Bharatiya Bima Yojana insurance is compulsory for ECR workers going to these countries. It gives an insurance cover of INR 10 lakh and other benefits. Keep a copy of the policy with your family; claims are made on eMigrate.",
      ],
      sources: [S.emigrate, S.pbby],
    },
    {
      heading: "5. Pre-departure orientation",
      paragraphs: [
        "The Government of India runs a one-day Pre-Departure Orientation Training (PDOT) for workers going abroad: the country's rules and culture, your rights, and where to get help. There is also an online version. Ask us where the nearest centre is.",
      ],
      sources: [S.pdot],
    },
    {
      heading: "6. Pack and prepare",
      paragraphs: ["Small things that help a lot if something goes wrong:"],
      bullets: [
        "Keep photocopies of your passport, visa, offer letter and certificates, and photos of them on your phone. Leave one set with your family.",
        "Give your family the employer's name, address and phone number, and save the help numbers on this page in your phone.",
        "Carry your passport, visa and offer letter in your hand luggage, not in the checked bag.",
        "Tell your family your flight details, and message them when you land.",
      ],
    },
    {
      heading: "7. In your first weeks",
      paragraphs: ["Keep your own copy of your contract and of every document you sign."],
      bullets: [
        "If the salary, food, accommodation or working hours are not as written in your offer letter, tell us on WhatsApp straight away.",
        "Contact the Indian embassy or consulate if you need help. Their numbers are in your country's section below.",
        "You can also register a complaint on MADAD, the Government of India's portal for Indians abroad.",
      ],
      sources: [S.madad],
    },
  ] satisfies ContentSection[],
  helpLines: [
    {
      name: "Pravasi Bharatiya Sahayata Kendra (Government of India helpline, 24x7, 11 Indian languages including Telugu and Hindi)",
      lines: ["From India (toll-free): 1800 11 3090", "From abroad: +91 11 2688 5021", "Email: helpline@mea.gov.in"],
      source: S.pbsk,
    },
    {
      name: "MADAD (complaints and help for Indians abroad)",
      lines: ["madad.gov.in"],
      source: S.madad,
    },
  ] satisfies HelpLine[],
  faqs: [
    {
      question: "Do I need emigration clearance?",
      answer: "Only if your passport is ECR and you are going for a job to an ECR country, such as the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain. ECNR passport holders do not need it.",
      source: S.emigrate,
    },
    {
      question: "Is the Pravasi Bharatiya Bima Yojana insurance compulsory?",
      answer: "Yes, for workers with an ECR passport going to ECR countries. Workers with an ECNR passport can also take it by registering on eMigrate.",
      source: S.pbby,
    },
    {
      question: "Can I go on a visit visa and find a job there?",
      answer: "No. Travel only on an employment visa arranged by your employer. A worker who goes on a visit visa has no work contract to protect them.",
      source: S.emigrate,
    },
    {
      question: "Does Venkat Sai charge for the job?",
      answer: "No. Venkat Sai never charges candidates a placement fee. Never pay anyone who promises you a job or a visa.",
    },
    {
      question: "Who do I call if I have a problem abroad?",
      answer: "The Indian embassy or consulate in that country, and the Pravasi Bharatiya Sahayata Kendra (+91 11 2688 5021 from abroad, or 1800 11 3090 toll-free from India). You can also register a complaint on MADAD and message us on WhatsApp.",
      source: S.pbsk,
    },
  ] satisfies FaqItem[],
};

/** Country page sections that matter before travel (pulled from the reviewed country content). */
export const BEFORE_YOU_FLY_COUNTRY_SECTIONS = /^(Documents you usually need|Help while you are in|Your rights at work|Your contract and rights|Skill verification test)/;
