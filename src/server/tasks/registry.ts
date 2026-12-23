import "server-only";

import { tasks as analyticsTasks } from "@/modules/analytics/tasks";
import { tasks as backupTasks } from "@/modules/backup/tasks";
import { tasks as candidatesTasks } from "@/modules/candidates/tasks";
import { tasks as checkinsTasks } from "@/modules/checkins/tasks";
import { tasks as employerFeedbackTasks } from "@/modules/employer-feedback/tasks";
import { tasks as employerPapersTasks } from "@/modules/employer-papers/tasks";
import { tasks as commercialTasks } from "@/modules/commercial/tasks";
import { tasks as contentTasks } from "@/modules/content/tasks";
import { tasks as documentRequestsTasks } from "@/modules/document-requests/tasks";
import { tasks as documentsTasks } from "@/modules/documents/tasks";
import { tasks as familyContactsTasks } from "@/modules/family-contacts/tasks";
import { tasks as filesTasks } from "@/modules/files/tasks";
import { tasks as helpRequestsTasks } from "@/modules/help-requests/tasks";
import { tasks as workerWelfareTasks } from "@/modules/worker-welfare/tasks";
import { tasks as identityTasks } from "@/modules/identity/tasks";
import { tasks as interviewScoresTasks } from "@/modules/interview-scores/tasks";
import { tasks as onlineInterviewsTasks } from "@/modules/online-interviews/tasks";
import { tasks as jobsTasks } from "@/modules/jobs/tasks";
import { tasks as notificationsTasks } from "@/modules/notifications/tasks";
import { tasks as offerCheckTasks } from "@/modules/offer-check/tasks";
import { tasks as operationsTasks } from "@/modules/operations/tasks";
import { tasks as organizationsTasks } from "@/modules/organizations/tasks";
import { tasks as ownerReportTasks } from "@/modules/owner-report/tasks";
import { tasks as exportsTasks } from "@/modules/exports/tasks";
import { tasks as privacyTasks } from "@/modules/privacy/tasks";
import { tasks as pushTasks } from "@/modules/push/tasks";
import { tasks as recruitmentTasks } from "@/modules/recruitment/tasks";
import { tasks as returningWorkersTasks } from "@/modules/returning-workers/tasks";
import { tasks as salaryChecksTasks } from "@/modules/salary-checks/tasks";
import { tasks as seoTasks } from "@/modules/seo-landing/tasks";
import { tasks as staffCheckTasks } from "@/modules/staff-check/tasks";
import { tasks as trainingTasks } from "@/modules/training/tasks";
import { tasks as walkinQueueTasks } from "@/modules/walkin-queue/tasks";
import { tasks as whatsappBatchesTasks } from "@/modules/whatsapp-batches/tasks";
import { tasks as workerStoriesTasks } from "@/modules/worker-stories/tasks";
import { tasks as callbacksTasks } from "@/modules/callbacks/tasks";
import { tasks as liveChatTasks } from "@/modules/live-chat/tasks";
import { tasks as socialTasks } from "@/modules/social/tasks";
import { tasks as backgroundTasksTasks } from "@/modules/background-tasks/tasks";
import { tasks as workerQuestionsTasks } from "@/modules/worker-questions/tasks";
import { tasks as campusDrivesTasks } from "@/modules/campus-drives/tasks";
import { tasks as duplicatesTasks } from "@/modules/duplicates/tasks";
import { tasks as complianceTasks } from "@/modules/compliance/tasks";
import { tasks as telegramAlertsTasks } from "@/modules/telegram-alerts/tasks";

import { tasks as systemTasks } from "./system-tasks";
import type { TaskHandlers } from "./types";

/** Every background task handler, keyed by task type. */
export const taskHandlers: TaskHandlers = {
  ...systemTasks,
  ...identityTasks,
  ...organizationsTasks,
  ...candidatesTasks,
  ...jobsTasks,
  ...recruitmentTasks,
  ...interviewScoresTasks,
  ...onlineInterviewsTasks,
  ...trainingTasks,
  ...documentsTasks,
  ...documentRequestsTasks,
  ...familyContactsTasks,
  ...checkinsTasks,
  ...helpRequestsTasks,
  ...workerWelfareTasks,
  ...employerFeedbackTasks,
  ...employerPapersTasks,
  ...returningWorkersTasks,
  ...salaryChecksTasks,
  ...seoTasks,
  ...operationsTasks,
  ...offerCheckTasks,
  ...staffCheckTasks,
  ...whatsappBatchesTasks,
  ...walkinQueueTasks,
  ...workerStoriesTasks,
  ...callbacksTasks,
  ...liveChatTasks,
  ...socialTasks,
  ...backgroundTasksTasks,
  ...workerQuestionsTasks,
  ...campusDrivesTasks,
  ...duplicatesTasks,
  ...complianceTasks,
  ...telegramAlertsTasks,
  ...commercialTasks,
  ...notificationsTasks,
  ...ownerReportTasks,
  ...exportsTasks,
  ...contentTasks,
  ...analyticsTasks,
  ...privacyTasks,
  ...filesTasks,
  ...pushTasks,
  ...backupTasks,
};
