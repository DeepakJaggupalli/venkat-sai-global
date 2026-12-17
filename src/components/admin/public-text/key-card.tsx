import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DEFAULT_LOCALE, LOCALE_LABELS } from "@/i18n/config";
import { discardDraftAction, publishDraftAction, revertTextAction } from "@/modules/public-text/actions";
import type { KeyTexts, LocaleText } from "@/modules/public-text/queries";
import { historyHref, isLockedKey, placeholdersOf } from "@/modules/public-text/scopes";

import { PublicTextEditor } from "./text-editor";

type Permissions = { canEdit: boolean; canPublish: boolean };

function LocaleState({ text }: { text: LocaleText }) {
  if (text.draft !== null) return <StatusBadge tone="warning" size="sm">Draft waiting</StatusBadge>;
  if (text.live !== null) return <StatusBadge tone="success" size="sm">Changed</StatusBadge>;
  return <StatusBadge tone="neutral" size="sm">Original</StatusBadge>;
}

/**
 * One text of a public page: per language the code text (read-only), the live change, the draft, and the editor with
 * Save draft / Publish, plus Publish draft, Discard draft and Revert to original.
 */
export function PublicTextKeyCard({ scope, item, english, timeZone, can }: { scope: string; item: KeyTexts; english: string | null; timeZone: string; can: Permissions }) {
  const locked = isLockedKey(scope, item.key);
  const placeholders = placeholdersOf(english ?? "");
  return (
    <SectionCard
      title={<span className="font-mono text-sm">{item.key}</span>}
      action={
        <Link href={historyHref(scope, item.key)} className="text-sm font-medium text-teal-strong underline-offset-4 hover:underline">
          History<span className="sr-only"> of {item.key}</span>
        </Link>
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        {item.locales.map((text) => {
          const language = LOCALE_LABELS[text.locale];
          const ref = { scope, key: item.key, locale: text.locale };
          const extra = can.canPublish ? (
            <>
              {text.draft !== null ? (
                <>
                  <ActionButton action={publishDraftAction.bind(null, ref)}>Publish draft</ActionButton>
                  <ActionButton action={discardDraftAction.bind(null, ref)} variant="ghost">
                    Discard draft
                  </ActionButton>
                </>
              ) : null}
              {text.live !== null || text.draft !== null ? (
                <ActionButton
                  action={revertTextAction.bind(null, ref)}
                  variant="ghost"
                  confirm={{ title: "Revert to the original text?", description: `The page shows the original ${language.english} text again. The change stays in the history.`, confirmLabel: "Revert" }}
                >
                  Revert to original
                </ActionButton>
              ) : null}
            </>
          ) : null;
          return (
            <div key={text.locale} className="min-w-0 space-y-3" data-testid="public-text-locale" data-locale={text.locale}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {language.english}
                  {text.locale !== DEFAULT_LOCALE ? (
                    <span lang={text.locale} className="ms-1 font-normal text-muted-foreground">
                      ({language.label})
                    </span>
                  ) : null}
                </h3>
                <LocaleState text={text} />
              </div>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Original text</dt>
                  <dd lang={text.code !== null ? text.locale : DEFAULT_LOCALE} className="break-words whitespace-pre-line text-foreground">
                    {text.code ?? <span className="text-muted-foreground">None in this language: visitors see the English text.</span>}
                  </dd>
                </div>
                {text.live !== null ? (
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">
                      Live now{text.publishedAt ? <> (since <DateText value={text.publishedAt} mode="datetime" timeZone={timeZone} />)</> : null}
                    </dt>
                    <dd lang={text.locale} className="break-words whitespace-pre-line text-foreground">
                      {text.live}
                    </dd>
                  </div>
                ) : null}
                {text.draft !== null ? (
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">
                      Draft{text.draftUpdatedAt ? <> (saved <DateText value={text.draftUpdatedAt} mode="datetime" timeZone={timeZone} />)</> : null}
                    </dt>
                    <dd lang={text.locale} className="break-words whitespace-pre-line text-foreground">
                      {text.draft}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {can.canEdit || can.canPublish ? (
                <PublicTextEditor
                  key={`${text.live ?? ""}\u0000${text.draft ?? ""}`}
                  scope={scope}
                  textKey={item.key}
                  locale={text.locale}
                  languageName={language.english}
                  startValue={text.draft ?? text.live ?? text.code ?? ""}
                  placeholders={placeholders}
                  locked={locked}
                  canEdit={can.canEdit}
                  canPublish={can.canPublish}
                  extra={extra}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
