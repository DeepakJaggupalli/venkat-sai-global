/**
 * Online multiple-choice tests for Venkat Sai courses. Layer 24 — after training.
 * A published test belongs to a course; enrolled learners (confirmed or in progress) take it from the People Portal.
 * Answers are marked automatically; passing completes the enrolment with the score, which creates the course
 * certificate for approval (src/modules/documents). Correct answers never leave the server.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { candidateProfiles } from "./candidates";
import { users } from "./core";
import { courses, enrolments } from "./training";

export const ONLINE_TEST_STATUSES = ["draft", "published", "archived"] as const;
export type OnlineTestStatus = (typeof ONLINE_TEST_STATUSES)[number];

export const onlineTests = pgTable(
  "online_tests",
  {
    id: pk(),
    courseId: uuid()
      .notNull()
      .references(() => courses.id),
    title: text().notNull(),
    instructions: text(),
    /** Percentage needed to pass (1-100). */
    passPercent: integer().notNull().default(60),
    /** How many tries a learner gets. */
    maxAttempts: integer().notNull().default(3),
    /** Pass completes the enrolment (and so creates the certificate for approval). */
    completesCourse: boolean().notNull().default(true),
    status: text({ enum: ONLINE_TEST_STATUSES }).notNull().default("draft"),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("online_tests_course_idx").on(t.courseId, t.status),
    index("online_tests_created_by_idx").on(t.createdByUserId),
    check("online_tests_pass_chk", sql`${t.passPercent} between 1 and 100`),
    check("online_tests_attempts_chk", sql`${t.maxAttempts} between 1 and 20`),
  ],
);

/** options: 2-6 answer texts; correctIndex: which one is right (0-based). */
export const onlineTestQuestions = pgTable(
  "online_test_questions",
  {
    id: pk(),
    testId: uuid()
      .notNull()
      .references(() => onlineTests.id, { onDelete: "cascade" }),
    position: integer().notNull().default(0),
    question: text().notNull(),
    options: jsonb().$type<string[]>().notNull(),
    correctIndex: integer().notNull(),
    ...timestamps,
  },
  (t) => [index("online_test_questions_test_idx").on(t.testId, t.position), check("online_test_questions_correct_chk", sql`${t.correctIndex} >= 0`)],
);

export const onlineTestAttempts = pgTable(
  "online_test_attempts",
  {
    id: pk(),
    testId: uuid()
      .notNull()
      .references(() => onlineTests.id),
    candidateId: uuid()
      .notNull()
      .references(() => candidateProfiles.id),
    enrolmentId: uuid().references(() => enrolments.id),
    attemptNumber: integer().notNull(),
    /** Chosen option per question id. */
    answers: jsonb().$type<Record<string, number>>().notNull(),
    correct: integer().notNull(),
    total: integer().notNull(),
    scorePercent: numeric({ precision: 5, scale: 2, mode: "number" }).notNull(),
    passed: boolean().notNull(),
    submittedAt: tstz().notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("online_test_attempts_number_uq").on(t.testId, t.candidateId, t.attemptNumber),
    index("online_test_attempts_candidate_idx").on(t.candidateId),
    index("online_test_attempts_enrolment_idx").on(t.enrolmentId),
  ],
);
