/** Worker stories — types shared by the server and the components (client-safe). */
import type { WorkerStoryEditKind, WorkerStoryLocale, WorkerStoryNameStyle, WorkerStorySource, WorkerStoryStatus, WorkerStoryText } from "@/db/schema/worker-stories";

/** A story as the public sees it: never the CV, the phone, the full name or a staff note. */
export type PublicStory = {
  id: string;
  displayName: string;
  trade: string;
  countryCode: string | null;
  countryName: string | null;
  story: string;
  helped: string | null;
  advice: string | null;
  locale: WorkerStoryLocale;
  /** Served by /stories/photo/<id> (only while the story is public with showPhoto and the photo passed the malware scan). */
  hasPhoto: boolean;
  publishedAt: Date;
  editKind: WorkerStoryEditKind | null;
};

/** Where a live story can be seen: the page of /stories its card is on, or a trade or country page that shows it. */
export type StoryViewTarget = { kind: "stories"; page: number } | { kind: "page"; path: string };

/** The worker's own story (People Portal or check-in link). */
export type OwnStory = {
  id: string;
  status: WorkerStoryStatus;
  /** Approved and placed on a page of the website. */
  live: boolean;
  /** Where to see it on the website (while live, and only a page that shows the card). */
  view: StoryViewTarget | null;
  locale: WorkerStoryLocale;
  nameStyle: WorkerStoryNameStyle;
  displayName: string | null;
  text: WorkerStoryText | null;
  proposedText: WorkerStoryText | null;
  hasPhoto: boolean;
  showPhoto: boolean;
  createdAt: Date;
};

export type StoryOwnerReason = "verify_phone" | "minor" | "not_eligible";

/** Who is writing and what they may do (resolved on the server for every page and action). */
export type StoryOwnerView = {
  via: "portal" | "checkin";
  /** The check-in code (check-in link only). */
  code: string | null;
  firstName: string;
  /** Previews of the two name styles, made from the CV name. */
  names: { firstName: string; initials: string };
  /** May send a new story now. */
  eligible: boolean;
  reason: StoryOwnerReason | null;
  defaults: { trade: string; countryCode: string | null };
  /** The latest story of this worker (any status), or null. */
  story: OwnStory | null;
};

export type StaffStoryListItem = {
  id: string;
  status: WorkerStoryStatus;
  live: boolean;
  displayName: string | null;
  trade: string;
  countryCode: string | null;
  countryName: string | null;
  locale: WorkerStoryLocale;
  source: WorkerStorySource;
  excerpt: string | null;
  hasPhoto: boolean;
  mentionsContactDetails: boolean;
  mentionsMoney: boolean;
  createdAt: Date;
  reviewedAt: Date | null;
  publishedAt: Date | null;
  withdrawnAt: Date | null;
};

export type StaffStoryDetail = StaffStoryListItem & {
  nameStyle: WorkerStoryNameStyle;
  text: WorkerStoryText | null;
  originalText: WorkerStoryText | null;
  proposedText: WorkerStoryText | null;
  proposedAt: Date | null;
  proposedByName: string | null;
  proposalOutcome: "declined" | "expired" | null;
  proposalClosedAt: Date | null;
  editKind: WorkerStoryEditKind | null;
  editedAt: Date | null;
  showPhoto: boolean;
  /** Private file URL for staff (candidates.manage through the file policy). */
  photoUrl: string | null;
  consentVersion: string;
  consentedAt: Date;
  consentToPublish: boolean;
  placement: { onStoriesPage: boolean; onTradePage: boolean; tradeSlug: string | null; onCountryPage: boolean; pinned: boolean };
  /** The registry country page of the story's country, when there is one. */
  countryPage: { name: string; slug: string } | null;
  suggestedTradeSlug: string | null;
  reviewedByName: string | null;
  staffNote: string | null;
  /** CV link (candidates.view only). */
  cv: { id: string; code: string; name: string } | null;
  /** The worker has a People Portal account (they get notifications); otherwise ask on WhatsApp. */
  hasAccount: boolean;
};

/** Counts per staff tab. */
export type StoryCounts = Record<"pending" | "waiting" | "live" | "approved_hidden" | "closed", number>;

/** Owner weekly report: counts only. */
export type StoryWeekSummary = { received: number; published: number; withdrawn: number; waitingForStaff: number; waitingForWorker: number };
