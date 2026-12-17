import type { WorkWord } from "./content";

/** Label props of the English for work components, built on the server from the worker-english namespace (i18n.ts). */

export type WordTableLabels = {
  english: string;
  hindi: string;
  telugu: string;
  say: string;
};

/** One flashcard: a word without its note (the note stays in the printed table). */
export type FlashcardWord = Omit<WorkWord, "note">;

export type FlashcardLabels = {
  title: string;
  intro: string;
  show: string;
  hide: string;
  previous: string;
  next: string;
  shuffle: string;
  knew: string;
  again: string;
  /** "Card {n} of {total}" */
  position: string;
  /** "I knew it: {knew}. Practise again: {again}." */
  score: string;
  /** "Round finished. You knew {knew} of {total} words." */
  done: string;
  restart: string;
  hindi: string;
  telugu: string;
  say: string;
  privacy: string;
};
