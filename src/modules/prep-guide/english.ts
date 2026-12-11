/**
 * The English guide: the source text and the reference for every translation (client-safe). Content rules are in
 * ./types.ts. Editing any string here takes the checked Hindi and Telugu guides offline (English is shown) until a
 * native speaker checks them again.
 */
import type { PrepGuideText } from "./types";

export const PREP_GUIDE_TEXT: PrepGuideText = {
  metaTitle: "Interview and Trade Test Guide for Gulf Jobs",
  metaDescription: "How Gulf job interviews and trade tests at Venkat Sai work: what to bring, what employers check, safety basics, honest answers and what you never pay for.",
  eyebrow: "Free guide",
  h1: "Get ready for your interview and trade test",
  intro: [
    "A plain guide for workers going for a Gulf job: how the employer's interview and the trade test at Venkat Sai work, what to bring, and how to show your real skills. Print it, or keep it on your phone.",
    "You never pay Venkat Sai a placement fee, and nobody can sell you a job, a visa or a pass in a test.",
  ],
  sections: {
    "how-it-works": {
      heading: "How it works at Venkat Sai",
      paragraphs: ["Every employer is different, but most Gulf jobs we recruit for follow these steps."],
      items: [
        "We call or WhatsApp you when a requirement matches your trade and experience.",
        "You come for the employer's interview. Some employers interview at our centre in Visakhapatnam on an interview day; others interview by phone or video.",
        "For skilled trades there is usually a practical trade test, where you show your work.",
        "We tell you the result. If you are selected, the next steps are the written offer letter, the medical test and the visa documents.",
        "Nothing is final until you have a written offer letter. Read it before you sign.",
      ],
    },
    interview: {
      heading: "The employer's interview",
      paragraphs: ["The employer, or someone who recruits for them, wants to know if you can do the job safely and if your experience is real. Interviews are often short and practical."],
      items: [
        "They ask about your experience: the kind of sites you worked on (for example construction, shipyard, oil and gas or a factory) and what you did there.",
        "They may ask you to explain a job step by step, name tools and materials, or read a simple drawing.",
        "They may ask a few safety questions, such as which PPE a task needs.",
        "If you do not understand a question, say so politely and ask them to repeat it. That is better than a guess.",
        "Keep your documents in one folder, so you can show them quickly when asked.",
      ],
    },
    "trade-test": {
      heading: "The trade test",
      paragraphs: ["A trade test is a practical test of your trade. You do a real task while a tester watches how you work, not only the finished piece."],
      items: [
        "Welders usually weld a test piece in a set position; fitters, electricians, riggers and scaffolders do a typical task of their trade.",
        "Listen to the instructions to the end, and ask if anything is not clear before you start.",
        "Wear your PPE from start to finish and keep your work area tidy. Testers notice safe habits.",
        "Work at your normal pace. Rushing causes mistakes. Tell the tester when you have finished.",
        "The result of a test at our centre is a Venkat Sai assessment. It is not a government certificate, and employers often test you again.",
        "Some countries ask for an official skill test for some trades. For example, Saudi Arabia runs a Skill Verification Programme with the National Skill Development Corporation in India. We tell you if your job needs it.",
      ],
    },
    bring: {
      heading: "What to bring",
      paragraphs: ["First read the What to bring note on your booking or entry pass: it is written for your date. Most days you need:"],
      items: [
        "Your passport, and a photocopy of its front and back pages",
        "Another identity card with your photo, if you have one",
        "Passport-size photos with a white background",
        "Your trade certificates and experience letters, with a photocopy of each",
        "Your CV, printed, if you have one",
        "Your booking code or entry pass",
        "Safety items when your date's note asks for them, such as safety shoes, a helmet, gloves or safety glasses",
        "A pen, and water to drink",
      ],
      note: "Show your original documents, but hand over only photocopies. Never leave your original passport with anyone before you have a written offer.",
    },
    checks: {
      heading: "What employers usually check",
      paragraphs: ["Employers look for workers who can do the job well and safely. They usually check:"],
      items: [
        "Trade skill: you do the task correctly, to the drawing or the instructions, with the right tools.",
        "Safety: you wear PPE without being told, and you know the main dangers of your trade.",
        "Experience: what you say matches your documents and the way you work in the test.",
        "Attitude: you come on time, listen, follow instructions and are honest about what you know.",
        "Fitness: you can do the physical work of the job. A medical test is also part of the process.",
      ],
    },
    safety: {
      heading: "Safety basics to know",
      paragraphs: ["These are general good habits that testers and employers look for. On every site, follow that site's safety rules and your supervisor."],
      items: [
        "Wear the right PPE for the task: helmet, safety shoes, gloves and eye protection, and a full body harness when you work at height.",
        "Check your tools, cables and equipment before you use them, and do not use anything damaged.",
        "Never work on electrical equipment until it is isolated and locked out (LOTO).",
        "Before hot work such as welding or cutting, clear away anything that can burn and keep a fire extinguisher close.",
        "Never stand or walk under a load that is being lifted.",
        "Keep walkways clear, and report hazards and near misses.",
        "If you are not sure a job is safe, stop and ask.",
      ],
    },
    answers: {
      heading: "Answering common questions honestly",
      paragraphs: ["Employers test you and check your documents, so a false claim usually comes out and can cost you the job. Give honest answers, in a few plain sentences."],
      qa: [
        { question: "Tell us about your experience.", answer: "Say where you have worked in your trade, for how long and what you did, in a few sentences. Count only real work." },
        { question: "What work can you do?", answer: "Name the tasks, machines or materials you have really worked with. If you are still learning something, say so." },
        { question: "Have you worked abroad before?", answer: "Answer truthfully, with the country and the kind of work. If not, say you are ready to learn the site rules." },
        { question: "Can you read drawings?", answer: "Say how well you read them, and give an example of a job you did from a drawing." },
        {
          question: "What salary do you expect?",
          answer: "Ask what the job offers. Make sure the salary, working hours, food and accommodation are written in your offer letter, and do not rely on spoken promises.",
        },
        { question: "Why should we choose you?", answer: "Give one or two real examples of good, safe work you have done, instead of general praise of yourself." },
      ],
      itemsHeading: "Questions you can ask the employer",
      items: [
        "What are the working hours, and is there overtime?",
        "Are food, accommodation and transport provided?",
        "How long is the contract, and how much leave is there?",
        "When will I get the written offer letter?",
      ],
    },
    "never-pay": {
      heading: "What you never pay for",
      paragraphs: ["Venkat Sai never charges candidates a placement fee. A trade test or interview for a job is paid for by the employer or by Venkat Sai, never by you."],
      items: [
        "Nobody can sell you a job, a visa, an interview or a pass in a trade test. If someone asks for money for any of these, it is a warning sign.",
        "If someone says they are from Venkat Sai and asks you for money, do not pay. Check with us first on our official contact details.",
        "Training is optional. A training seat or test that you book for yourself, not for a job, may have a fee: it is written on the date before you book, and paying it never means you will get a job or a visa.",
        "Check that any recruiting agent is registered on eMigrate, the Government of India portal.",
        "Report fraud on MADAD or the National Cyber Crime Reporting Portal.",
      ],
    },
    after: {
      heading: "After the interview and test",
      paragraphs: ["If you are selected, take each step calmly and keep copies of everything."],
      items: [
        "Wait for the written offer letter, and check the job title, salary, working hours, food and accommodation in it before you sign.",
        "If your passport is ECR, you need emigration clearance on eMigrate before you leave India for a job in the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain.",
        "The Government of India runs PDOT (Pre-Departure Orientation Training) for workers going abroad.",
        "Before you travel, go through your documents with your family, and learn a few Arabic words for work.",
      ],
    },
  },
  labels: {
    breadcrumbHome: "Home",
    breadcrumb: "Interview and trade test guide",
    language: "Language",
    print: "Print or save as PDF",
    whatsapp: "Ask us on WhatsApp",
    whatsappMessage: "Hello Venkat Sai, I have a question about my interview or trade test.",
    onThisPage: "On this page",
    source: "Source:",
    sources: "Sources:",
    newTab: "(opens in a new tab)",
    honestAnswer: "How to answer",
    checked: "Translation checked on {date}. If anything is unclear, the English version is the reference.",
    readEnglish: "Read in English",
    reviewNote:
      "The official information on this page was checked against the linked sources on {date}. Rules change, so confirm with the official source before you act. This is general guidance, not legal advice, and no job or visa is promised.",
    nextHeading: "Get ready",
    links: {
      sendCv: "Send your CV, free",
      practiceTests: "Free practice tests",
      siteSafetyTest: "Site safety practice test",
      book: "Book a trade test",
      beforeYouFly: "Before you fly: checklist",
      arabic: "Arabic for work: phrasebook",
      safeRecruitment: "How to stay safe from fake agents",
      verifyStaff: "Verify our staff",
      verifyCertificate: "Check a certificate or letter",
    },
  },
};
