import { Star, UserMinus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ActionButton } from "@/components/admin/action-button";
import { AssignStaffForm } from "@/components/admin/branches/assign-staff-form";
import { BranchForm } from "@/components/admin/branches/branch-form";
import { listStaffOptions } from "@/components/admin/queries";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { closeBranchAction, removeStaffAction, reopenBranchAction, setMainBranchAction } from "@/modules/branches/actions";
import { BRANCH_STATUS_LABELS, BRANCH_STATUS_TONES, BRANCHES_ASSIGN, BRANCHES_EDIT, BRANCHES_PATH, BRANCHES_VIEW } from "@/modules/branches/labels";
import { getBranch } from "@/modules/branches/queries";
import { formatOfficePhone } from "@/modules/branches/rules";
import { requireStaff, staffCan } from "@/modules/identity/authz";

export const metadata: Metadata = { title: "Branch" };

/**
 * /admin/branches/[id] (settings.view): the branch's details (edited with settings.manage), its staff (users.manage)
 * and close, reopen or make it the main office. The main office cannot be closed.
 */
export default async function BranchPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(BRANCHES_VIEW);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const branch = await getBranch(ctx, id);
  if (!branch) notFound();
  const canEdit = staffCan(ctx, BRANCHES_EDIT);
  const canAssign = staffCan(ctx, BRANCHES_ASSIGN) && branch.status === "active";
  const memberIds = new Set(branch.members.map((m) => m.userId));
  const staffChoices = canAssign ? (await listStaffOptions()).filter((s) => !memberIds.has(s.value)) : [];
  const active = branch.status === "active";

  const headerActions = canEdit
    ? [
        active && !branch.isMain ? (
          <ActionButton key="main" action={setMainBranchAction.bind(null, { id: branch.id })} icon={<Star aria-hidden="true" />} confirm={{ title: "Make this the main office?", description: "The current main office stays open as a branch.", confirmLabel: "Make main office" }}>
            Make main office
          </ActionButton>
        ) : null,
        active && !branch.isMain ? (
          <ActionButton
            key="close"
            action={closeBranchAction.bind(null, { id: branch.id })}
            confirm={{ title: `Close ${branch.name}?`, description: "Old dates, queues and CVs keep this branch. It is no longer offered for new ones and leaves the contact page. You can reopen it later.", confirmLabel: "Close branch", destructive: true }}
            testId="branch-close"
          >
            Close branch
          </ActionButton>
        ) : null,
        !active ? (
          <ActionButton key="reopen" action={reopenBranchAction.bind(null, { id: branch.id })} testId="branch-reopen">
            Reopen branch
          </ActionButton>
        ) : null,
      ].filter(Boolean)
    : [];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={branch.name}
        description={`${branch.code}${branch.city ? ` · ${branch.city}` : ""}${branch.isMain ? " · Main office" : ""}`}
        status={
          <StatusBadge tone={BRANCH_STATUS_TONES[branch.status]} size="sm">
            {BRANCH_STATUS_LABELS[branch.status]}
          </StatusBadge>
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Branches", href: BRANCHES_PATH }, { label: branch.name }]}
        actions={headerActions.length ? headerActions : undefined}
      />
      {!active && branch.closedAt ? (
        <p className="text-sm text-muted-foreground">
          Closed on <DateText value={branch.closedAt} mode="date" />. Old records keep this branch; it is not offered for new ones and is not on the contact page.
        </p>
      ) : null}

      <SectionCard title="Branch details" description={canEdit ? "Everything except the staff notes may be shown on the contact page." : undefined}>
        {canEdit ? (
          <BranchForm branch={branch} />
        ) : (
          <KeyValueList
            columns={2}
            items={[
              { label: "Address", value: branch.address, fullWidth: true },
              { label: "Office phone", value: branch.phoneE164 ? formatOfficePhone(branch.phoneE164) : null },
              { label: "Office WhatsApp", value: branch.whatsappE164 ? formatOfficePhone(branch.whatsappE164) : null },
              { label: "Office email", value: branch.email },
              { label: "Map link", value: branch.mapUrl },
              { label: "Contact page", value: branch.showOnContact ? "Shown while active" : "Not shown" },
              { label: "Staff notes", value: branch.notes, fullWidth: true },
            ]}
          />
        )}
      </SectionCard>

      <SectionCard
        title="Staff at this branch"
        description="Each staff member belongs to one branch. New test and training dates and token queues they open get their branch."
      >
        <div className="space-y-6">
          {branch.members.length ? (
            <ul role="list" className="divide-y divide-border" data-testid="branch-members">
              {branch.members.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="text-sm font-medium text-foreground">{m.name}</span>
                  {staffCan(ctx, BRANCHES_ASSIGN) ? (
                    <ActionButton action={removeStaffAction.bind(null, { userId: m.userId })} icon={<UserMinus aria-hidden="true" />} confirm={{ title: `Take ${m.name} out of this branch?`, confirmLabel: "Remove" }}>
                      Remove
                    </ActionButton>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No staff in this branch yet.</p>
          )}
          {canAssign ? (
            staffChoices.length ? (
              <AssignStaffForm branchId={branch.id} staff={staffChoices} />
            ) : (
              <p className="text-sm text-muted-foreground">Every active staff member is already in this branch.</p>
            )
          ) : !active ? (
            <p className="text-sm text-muted-foreground">Reopen the branch to add staff.</p>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
