/** Label props of the worker-facing client components (client-safe; filled from the worker-questions namespace). */

export type AskFormLabels = {
  topic: string;
  topicChoose: string;
  topics: { value: string; label: string }[];
  question: string;
  questionHint: string;
  /** "{count} of {max} characters" with {max} already filled in. */
  counter: string;
  submit: string;
  sending: string;
  sent: string;
  errors: { title: string; topic: string; question: string; tooMany: string; maxOpen: string; off: string; generic: string };
};

export type RemoveLabels = {
  remove: string;
  title: string;
  body: string;
  confirm: string;
  cancel: string;
  removing: string;
  removed: string;
  /** Shown in place of the server message when Remove fails (the server speaks English). */
  error: string;
};
