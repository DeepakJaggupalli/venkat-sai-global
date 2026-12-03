/**
 * Skill videos: short videos of a worker at work (for example a 6G weld), kept as links to YouTube (unlisted), Vimeo or
 * Google Drive, so nothing heavy is stored here. Layer 28 — after cv_submissions and candidates.
 * A worker adds a link in the People Portal, or staff add one on the CV page. Staff approve it before it is shared;
 * approved videos go to employers through a private page link.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { candidateProfiles } from "./candidates";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

export const SKILL_VIDEO_STATUSES = ["pending", "approved", "rejected"] as const;
export type SkillVideoStatus = (typeof SKILL_VIDEO_STATUSES)[number];

export const SKILL_VIDEO_PROVIDERS = ["youtube", "vimeo", "drive", "other"] as const;
export type SkillVideoProvider = (typeof SKILL_VIDEO_PROVIDERS)[number];

export const skillVideos = pgTable(
  "skill_videos",
  {
    id: pk(),
    /** Added by staff for a CV, or by the worker from the People Portal (candidate profile). */
    cvSubmissionId: uuid().references(() => cvSubmissions.id),
    candidateId: uuid().references(() => candidateProfiles.id),
    url: text().notNull(),
    provider: text({ enum: SKILL_VIDEO_PROVIDERS }).notNull(),
    title: text().notNull(),
    trade: text(),
    status: text({ enum: SKILL_VIDEO_STATUSES }).notNull().default("pending"),
    rejectReason: text(),
    reviewedAt: tstz(),
    reviewedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    addedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("skill_videos_cv_idx").on(t.cvSubmissionId),
    index("skill_videos_candidate_idx").on(t.candidateId),
    index("skill_videos_status_idx").on(t.status, t.createdAt),
    index("skill_videos_reviewed_by_idx").on(t.reviewedByUserId),
    index("skill_videos_added_by_idx").on(t.addedByUserId),
    check("skill_videos_owner_chk", sql`${t.cvSubmissionId} is not null or ${t.candidateId} is not null`),
    check("skill_videos_url_chk", sql`${t.url} ~ '^https://' and char_length(${t.url}) <= 500`),
    check("skill_videos_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 120`),
    check("skill_videos_trade_chk", sql`${t.trade} is null or char_length(${t.trade}) <= 80`),
    check("skill_videos_reason_chk", sql`${t.rejectReason} is null or char_length(${t.rejectReason}) <= 300`),
  ],
);
