"use client";

import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, Repeat, RotateCcw, Shuffle } from "lucide-react";
import { useId, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import type { FlashcardLabels, FlashcardWord } from "@/modules/work-english/types";

/** `size` different positions of a list of `count`, in random order (Fisher-Yates). Runs only on a click, never on render. */
function randomDeck(count: number, size: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all.slice(0, size);
}

/**
 * Flashcard practice: the English word first, "Show meaning" reveals the Hindi and Telugu meaning (announced politely).
 * "I knew it" / "Practise again" count in this component only and move on; nothing is stored or sent anywhere. The
 * first round is the first words in page order (the same on the server and in the browser); Shuffle deals a new random
 * round from every word shown on the page.
 */
export function Flashcards({ words, perRound, labels }: { words: readonly FlashcardWord[]; perRound: number; labels: FlashcardLabels }) {
  const size = Math.min(perRound, words.length);
  const [deck, setDeck] = useState<number[]>(() => Array.from({ length: size }, (_, i) => i));
  const [pos, setPos] = useState(0);
  const [shown, setShown] = useState(false);
  const [knew, setKnew] = useState(0);
  const [again, setAgain] = useState(0);
  const meaningId = useId();

  const word = pos < deck.length ? words[deck[pos]!] : undefined;

  function start(next: number[]) {
    setDeck(next);
    setPos(0);
    setShown(false);
    setKnew(0);
    setAgain(0);
  }

  function go(to: number) {
    setPos(Math.max(0, Math.min(to, deck.length)));
    setShown(false);
  }

  function answer(known: boolean) {
    if (known) setKnew((n) => n + 1);
    else setAgain((n) => n + 1);
    go(pos + 1);
  }

  return (
    <section aria-labelledby="work-english-cards" className="rounded-3xl border border-border bg-white p-6 sm:p-8" data-print="hide" data-testid="work-english-cards">
      <h2 id="work-english-cards" className="font-heading text-2xl font-semibold text-navy">
        {labels.title}
      </h2>
      <p className="mt-2 max-w-3xl leading-relaxed text-foreground/85">{labels.intro}</p>

      <div className="mt-6 rounded-2xl border border-border bg-surface-subtle p-6 text-center sm:p-10">
        {word ? (
          <>
            <div aria-live="polite" aria-atomic="true">
              <p className="text-sm text-muted-foreground">{formatLabel(labels.position, { n: pos + 1, total: deck.length })}</p>
              <p lang="en" className="mt-3 font-heading text-3xl font-semibold text-foreground sm:text-4xl" data-testid="work-english-card-word">
                {word.english}
              </p>
            </div>
            <Button type="button" variant="outline" className="mt-6 min-h-11" aria-expanded={shown} aria-controls={meaningId} onClick={() => setShown((s) => !s)}>
              {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {shown ? labels.hide : labels.show}
            </Button>
            <div id={meaningId} aria-live="polite" className="mt-6 min-h-24">
              {shown ? (
                <dl className="mx-auto grid max-w-xl gap-4 text-start sm:grid-cols-2 motion-safe:animate-in motion-safe:fade-in">
                  <div>
                    <dt className="text-sm text-muted-foreground">{labels.hindi}</dt>
                    <dd lang="hi" className="mt-1 text-xl font-medium text-foreground">
                      {word.hi}
                    </dd>
                    {word.sayHi ? (
                      <dd className="mt-1 text-sm text-muted-foreground">
                        {labels.say}: <span lang="hi">{word.sayHi}</span>
                      </dd>
                    ) : null}
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">{labels.telugu}</dt>
                    <dd lang="te" className="mt-1 text-xl font-medium text-foreground">
                      {word.te}
                    </dd>
                    {word.sayTe ? (
                      <dd className="mt-1 text-sm text-muted-foreground">
                        {labels.say}: <span lang="te">{word.sayTe}</span>
                      </dd>
                    ) : null}
                  </div>
                </dl>
              ) : null}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button type="button" className="min-h-11" onClick={() => answer(true)} data-testid="work-english-knew">
                <Check aria-hidden="true" />
                {labels.knew}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => answer(false)} data-testid="work-english-again">
                <Repeat aria-hidden="true" />
                {labels.again}
              </Button>
            </div>
          </>
        ) : (
          <p aria-live="polite" className="text-lg font-medium text-foreground" data-testid="work-english-done">
            {formatLabel(labels.done, { knew, total: deck.length })}
          </p>
        )}
      </div>

      <p className="mt-4 text-center text-sm text-muted-foreground">{formatLabel(labels.score, { knew, again })}</p>

      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => go(pos - 1)} disabled={pos === 0}>
          <ChevronLeft aria-hidden="true" />
          {labels.previous}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => go(pos + 1)} disabled={!word}>
          {labels.next}
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => start(randomDeck(words.length, size))}>
          <Shuffle aria-hidden="true" />
          {labels.shuffle}
        </Button>
        {word ? null : (
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => start(deck)}>
            <RotateCcw aria-hidden="true" />
            {labels.restart}
          </Button>
        )}
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">{labels.privacy}</p>
    </section>
  );
}
