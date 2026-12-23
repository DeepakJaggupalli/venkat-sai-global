"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";

/**
 * A confirmed quote action that moves to another page afterwards: "Delete draft" goes back to the list, "Revise" opens
 * the new draft (`{id}` in `href` is replaced by `data.id`).
 */
export function NavigateActionButton({
  action,
  href,
  children,
  confirm,
  variant = "outline",
}: {
  action: () => Promise<ActionResult<{ id: string } | undefined>>;
  href: string;
  children: ReactNode;
  confirm: { title: string; description: string; confirmLabel: string; destructive?: boolean };
  variant?: "outline" | "ghost" | "destructive";
}) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant={variant} size="sm">
          {children}
        </Button>
      }
      title={confirm.title}
      description={confirm.description}
      confirmLabel={confirm.confirmLabel}
      variant={confirm.destructive ? "destructive" : "default"}
      onConfirm={async () => {
        const result = await action();
        if (result.ok) router.push(href.replace("{id}", result.data?.id ?? ""));
        return result;
      }}
    />
  );
}
