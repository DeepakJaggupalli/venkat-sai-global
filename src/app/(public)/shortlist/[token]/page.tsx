import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LinkProblem } from "@/components/employer-shortlists/link-problem";
import { ShortlistView } from "@/components/employer-shortlists/shortlist-view";
import { getRequestMeta } from "@/lib/request";
import { SHORTLIST_FEATURE } from "@/modules/employer-shortlists/constants";
import { pageRateLimited, recordShortlistOpen, resolveShortlistLink } from "@/modules/employer-shortlists/public";
import { isLinkPreviewBot } from "@/modules/employer-shortlists/rules";
import { shortlistPath } from "@/modules/employer-shortlists/tokens";
import { requireFeature } from "@/modules/settings/feature-gate";

import { answerShortlistAction } from "./actions";

/** Generic on purpose: link previews and browser history carry no candidate or employer data. */
export const metadata: Metadata = { title: "Candidate shortlist", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * /shortlist/<signed token>: the private page Venkat Sai sends an employer (no login). Link previews get a page without
 * data; forged links 404; expired, stopped or closed links say so without candidate data. Opens are counted per IP
 * hash and logged per person. Not tracked by analytics (privacy-rules EXCLUDED_PATH_PREFIXES).
 */
export default async function EmployerShortlistPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature(SHORTLIST_FEATURE);
  const { token } = await params;
  const meta = await getRequestMeta();
  if (isLinkPreviewBot(meta.userAgent)) return <LinkProblem notice="preview" />;
  if (await pageRateLimited(meta)) return <LinkProblem notice="busy" />;
  const link = await resolveShortlistLink(token);
  if (link.kind === "invalid") notFound();
  if (link.kind === "problem") return <LinkProblem notice={link.state} />;
  await recordShortlistOpen(link.view, meta);
  const base = shortlistPath(token);
  return <ShortlistView view={link.view} mode="employer" token={token} answerAction={answerShortlistAction} pdfHref={(n) => `${base}/pack/${n}`} />;
}
