/**
 * /faqs: the headings and help texts of the page (the original text of scope "page:/faqs"). The questions, answers and
 * audience names stay in Content.
 */

export const FAQS_ORIGINAL = {
  "hero.eyebrow": "Help",
  "hero.title": "Frequently asked questions",
  "hero.description": "Answers to the questions we hear most often. If you cannot find what you need, our support team can help.",
  "tabs.label": "Questions for",
  "tabs.everyone": "Everyone",
  "empty.title": "No questions published yet",
  "empty.titleAudience": "No questions for {audience} yet",
  "empty.description": "Our team is preparing answers to common questions. In the meantime, contact us and we will help directly.",
  "help.title": "Still have a question?",
  "help.text": "Our support team replies by email. Signed-in users can track requests in their portal.",
} as const satisfies Record<string, string>;
