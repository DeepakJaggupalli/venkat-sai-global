import type { CvTextField } from "./schemas";

/** Words of the CV maker form (client props, from the worker-cv-maker namespace in the page language). */
export type CvMakerLabels = {
  formTitle: string;
  intro: string;
  englishNote: string;
  requiredNote: string;
  sections: { post: string; about: string; contact: string; passport: string; abroad: string; india: string; photo: string; declaration: string };
  passportHint: string;
  experienceHint: string;
  fields: Record<CvTextField, string>;
  hints: Partial<Record<CvTextField, string>>;
  maritalChoose: string;
  marital: Record<string, string>;
  passport: { number: string; dateOfIssue: string; dateOfExpiry: string; placeOfIssue: string };
  row: { title: string; organisation: string; location: string; from: string; to: string; current: string; designation: string; add: string; remove: string; none: string; max: string };
  photo: { label: string; hint: string; remove: string; useProfile: string; noProfilePhoto: string; profileLink: string; tooLarge: string };
  declaration: { include: string; place: string };
  download: { button: string; pending: string; done: string };
  send: {
    title: string;
    intro: string;
    trade: string;
    chooseTrade: string;
    otherTrade: string;
    tradeOther: string;
    country: string;
    anyCountry: string;
    consent: string;
    privacyLink: string;
    button: string;
    pending: string;
    free: string;
    sentTitle: string;
    sentText: string;
    statusLink: string;
  };
  save: { button: string; confirmTitle: string; confirmText: string; confirm: string; cancel: string; pending: string; done: string };
  errors: { summaryTitle: string; network: string; server: string };
};

export type CvMakerOption = { value: string; label: string };
