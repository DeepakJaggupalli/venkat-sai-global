import "server-only";

import { and, eq, inArray, isNull, lt, notInArray } from "drizzle-orm";

import { db } from "@/db";
import { files as fileRows } from "@/db/schema";
import { socialPosts } from "@/db/schema/social-posts";
import { softDeleteFile } from "@/modules/files";
import { getSetting } from "@/modules/settings";
import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * social.send_queued (every 5 minutes, switch social.posting): send due rows of the Posted to log.
 * social.cleanup (daily, no switch: deletion always runs): delete log rows older than social.keep_days that are not
 * waiting or sending, and the prepared pictures no other row uses.
 */
export const tasks: TaskHandlers = {
  "social.send_queued": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("social.send_queued", ctx)) return;
    const { sendDueSocialPosts } = await import("./sender");
    const summary = await sendDueSocialPosts();
    ctx.log("social.send_queued finished", summary);
  },
  "social.cleanup": async (_payload, ctx) => {
    const keepDays = Math.max(30, await getSetting("social.keep_days"));
    const cutoff = new Date(Date.now() - keepDays * 24 * 3600_000);
    const deleted = await db
      .delete(socialPosts)
      .where(and(lt(socialPosts.createdAt, cutoff), notInArray(socialPosts.status, ["queued", "sending"])))
      .returning({ imageFileId: socialPosts.imageFileId });
    const deletedIds = [...new Set(deleted.map((r) => r.imageFileId).filter((id): id is string => Boolean(id)))];
    // Only pictures this engine made (purpose social_image): a source poster or cover is never removed here.
    const fileIds = deletedIds.length
      ? (
          await db
            .select({ id: fileRows.id })
            .from(fileRows)
            .where(and(inArray(fileRows.id, deletedIds), eq(fileRows.purpose, "social_image"), isNull(fileRows.deletedAt)))
        ).map((r) => r.id)
      : [];
    let files = 0;
    if (fileIds.length) {
      const stillUsed = await db.selectDistinct({ id: socialPosts.imageFileId }).from(socialPosts).where(inArray(socialPosts.imageFileId, fileIds));
      const used = new Set(stillUsed.map((r) => r.id));
      for (const fileId of fileIds) {
        if (used.has(fileId)) continue;
        if (await softDeleteFile(fileId, { actorUserId: null, reason: "Posted to log row deleted after the keep period" })) files++;
      }
    }
    ctx.log("social.cleanup finished", { rows: deleted.length, files });
  },
};
