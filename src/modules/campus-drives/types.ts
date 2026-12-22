/** Labels of the student sign-up form (client-safe), in the page language (campus-drive namespace). */
export type SignupFormLabels = {
  title: string;
  fullName: string;
  phone: string;
  phoneHint: string;
  trade: string;
  tradeChoose: string;
  tradeOther: string;
  tradeOtherHint: string;
  course: string;
  courseHint: string;
  optional: string;
  adult: string;
  consent: string;
  share: string;
  shareHint: string;
  privacy: string;
  submit: string;
  sending: string;
  done: { title: string; text: string; updated: string };
  minor: { title: string; text: string };
  errors: {
    title: string;
    fullName: string;
    phone: string;
    trade: string;
    consent: string;
    rateLimited: string;
    closed: string;
    full: string;
    off: string;
    generic: string;
  };
};

/** What the sign-up form shows after sending: signed up, details updated, or the under-18 stop message (nothing stored). */
export type SignupResult = { kind: "done" | "updated" | "minor" };
