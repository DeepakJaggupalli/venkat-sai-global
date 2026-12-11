import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { StaffTaskListItem } from "@/modules/operations/queries";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/admin/cv-submissions/x",
  useSearchParams: () => new URLSearchParams(),
}));
// Server Actions (database, session) are not called while rendering.
vi.mock("@/modules/operations/admin-actions", () => ({
  createStaffTaskAction: vi.fn(),
  quickFollowUpAction: vi.fn(),
}));

import { RecordTasksView, type RecordTasksViewProps } from "./record-tasks-view";

const CV = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";
const ME = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = new Date("2026-12-11T06:00:00Z");

function task(overrides: Partial<StaffTaskListItem> = {}): StaffTaskListItem {
  return {
    id: "9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b",
    title: "Follow up: CV VSG-CV-000123",
    description: null,
    status: "todo",
    priority: "normal",
    dueAt: new Date("2026-12-12T03:30:00Z"),
    assignedToUserId: ME,
    createdByUserId: ME,
    organizationId: null,
    relatedType: "cv_submission",
    relatedId: CV,
    completedAt: null,
    completedByUserId: null,
    reminderSentAt: null,
    recurrence: "none",
    repeatedFromTaskId: null,
    snoozeCount: 0,
    firstDueAt: null,
    createdAt: new Date("2026-12-10T06:00:00Z"),
    updatedAt: new Date("2026-12-10T06:00:00Z"),
    assigneeName: "Lakshmi",
    createdByName: "Lakshmi",
    relatedLabel: "CV VSG-CV-000123",
    ...overrides,
  };
}

function render(props: Partial<RecordTasksViewProps> = {}) {
  return renderToStaticMarkup(
    <RecordTasksView relatedType="cv_submission" relatedId={CV} items={[]} total={0} staff={[{ value: ME, label: "Lakshmi" }]} viewerId={ME} now={NOW} zone="Asia/Kolkata" {...props} />,
  );
}

describe("RecordTasksView", () => {
  it("shows the empty state and labelled one-click follow-ups", () => {
    const html = render();
    expect(html).toContain("Tasks and follow-ups");
    expect(html).toContain("No open tasks on this record.");
    expect(html).toMatch(/role="group" aria-labelledby="follow-up-[^"]+"/);
    expect(html).toContain("Remind me to follow up:");
    for (const label of ["Tomorrow", "In 3 days", "Next week", "More options"]) expect(html).toContain(label);
    expect(html).not.toContain("See all");
  });

  it("lists open tasks with text badges, not colour alone", () => {
    const html = render({
      items: [task({ dueAt: new Date("2026-12-10T03:30:00Z"), snoozeCount: 2, recurrence: "weekly", priority: "urgent" }), task({ id: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e", assigneeName: null })],
      total: 12,
    });
    expect(html).toContain("Overdue");
    expect(html).toContain("Snoozed 2 times");
    expect(html).toContain("Every week");
    expect(html).toContain("Urgent priority");
    expect(html).toContain("For Lakshmi");
    expect(html).toContain("Not assigned");
    expect(html).toContain('href="/admin/tasks?task=9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b"');
    expect(html).toContain("See all 12");
    expect(html).toContain(`/admin/tasks?view=record&amp;type=cv_submission&amp;id=${CV}`);
  });
});
