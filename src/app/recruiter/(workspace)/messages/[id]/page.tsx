import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MessageDetailView } from "@/components/messages/portal-messages";
import { env } from "@/lib/env";
import { requireOrgMember } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Conversation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.messages");
  await requireFeature("messages.portal");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return (
    <MessageDetailView
      actor={{ kind: "org", ctx }}
      portal="recruiter"
      basePath="/recruiter/messages"
      threadId={id}
      organizationId={ctx.organization.id}
      timeZone={ctx.user.timezone ?? env().DEFAULT_TIMEZONE}
    />
  );
}
