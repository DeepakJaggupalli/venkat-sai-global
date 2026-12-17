import type { CallbackLanguage, CallbackOutcome, CallbackStatus, CallbackTimeWindow, CallbackTopic } from "@/db/schema/callback-requests";

/** What the public form shows after sending (code and dueAt are null when the request was dropped as spam). */
export type CallbackSubmitResult = { code: string | null; dueAt: string | null; timeWindow: CallbackTimeWindow };

type Option<T extends string> = { value: T; label: string };

/** Every label of the public form in the page language (worker-callback namespace, filled on the server). */
export type CallbackFormLabels = {
  title: string;
  name: string;
  phone: string;
  phoneHint: string;
  window: string;
  windowHint: string;
  language: string;
  topic: string;
  consent: string;
  privacy: string;
  minor: string;
  submit: string;
  sending: string;
  windows: Option<CallbackTimeWindow>[];
  languages: Option<CallbackLanguage>[];
  topics: Option<CallbackTopic>[];
  /** Window names in the success message ("morning"), by window. */
  windowWords: Record<CallbackTimeWindow, string>;
  done: { title: string; reference: string; when: string; noCode: string; retry: string };
  errors: { title: string; name: string; phone: string; window: string; language: string; topic: string; consent: string; rateLimited: string; off: string; generic: string };
};

export type CallbackListItem = {
  id: string;
  code: string;
  name: string;
  phoneMasked: string;
  topic: CallbackTopic;
  language: CallbackLanguage;
  timeWindow: CallbackTimeWindow;
  status: CallbackStatus;
  attempts: number;
  lastOutcome: CallbackOutcome | null;
  dueAt: Date;
  dueBy: Date;
  closedAt: Date | null;
  createdAt: Date;
  assigneeName: string | null;
  assignedToMe: boolean;
};

export type CallbackDetail = CallbackListItem & {
  staffNote: string | null;
  lastCalledAt: Date | null;
  lastCalledByName: string | null;
  closedByName: string | null;
  sourcePage: string | null;
  locale: string | null;
  privacyNoticeVersion: string | null;
  cv: { id: string; code: string } | null;
  task: { id: string; title: string; status: string } | null;
  lead: { id: string; code: string } | null;
};
