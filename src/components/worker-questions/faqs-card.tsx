import { MessageCircleQuestionMark } from "lucide-react";
import Link from "next/link";

import { WORKER_QUESTIONS_PUBLIC_PATH } from "@/modules/worker-questions/constants";
import { workerQuestionsT } from "@/modules/worker-questions/i18n";

/**
 * "Questions from workers" card on /faqs (an English page). The caller renders it only while
 * linkOn("/faqs/workers") (site.worker_questions and its parents); its words are editable in Website text.
 */
export async function WorkerQuestionsFaqCard() {
  const t = await workerQuestionsT("en");
  return (
    <div className="mt-12 flex flex-col gap-4 rounded-xl border border-border/80 bg-card p-6 sm:flex-row sm:items-center sm:justify-between" data-testid="worker-questions-card">
      <div className="flex items-start gap-3">
        <MessageCircleQuestionMark className="mt-0.5 size-5 shrink-0 text-teal-strong" aria-hidden="true" />
        <div>
          <h2 className="font-semibold text-navy">{t("card.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("card.body")}</p>
        </div>
      </div>
      <Link href={WORKER_QUESTIONS_PUBLIC_PATH} className="text-sm font-semibold text-teal-strong hover:underline">
        {t("card.link")}
      </Link>
    </div>
  );
}
