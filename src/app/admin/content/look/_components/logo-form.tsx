"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { Logo } from "@/components/brand/logo";
import { SiteLogo, type SiteLogoData } from "@/components/brand/site-logo";
import { FileUpload } from "@/components/files";
import { Callout } from "@/components/shared/callout";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/site";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { removeSiteLogoAction, saveSiteLogoAction } from "@/modules/site-look/actions";
import { LOGO_ALT_MAX } from "@/modules/site-look/schemas";

export type LogoFormValues = { assetId: string; alt: string; live: SiteLogoData | null } | null;

/**
 * The header and footer logo: a preview of what the website shows now, an upload (media library, purpose cms_media;
 * needs media.manage), the text alternative and "Use the standard logo". Read-only without content.publish.
 */
export function LogoForm({ logo, canChange, canUpload }: { logo: LogoFormValues; canChange: boolean; canUpload: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveSiteLogoAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium">The website shows now</p>
        <div className="flex min-h-16 items-center rounded-lg border border-border bg-white px-4 py-3">
          {logo?.live ? <SiteLogo logo={logo.live} className="h-9 w-auto" /> : <Logo className="h-9 w-auto" />}
        </div>
        {logo && !logo.live ? (
          <Callout tone="warning" title="The uploaded logo is not shown">
            It is no longer public in the media library (archived, deleted, made internal or it failed the security check), so the website shows the standard logo.{" "}
            <Link href={CONTENT_ADMIN_PATHS.mediaAsset(logo.assetId)} className="font-semibold underline underline-offset-4">
              Open it in the media library
            </Link>
            , upload it again or use the standard logo.
          </Callout>
        ) : null}
      </div>

      {canChange ? (
        <form action={formAction} noValidate className="space-y-4" data-testid="site-look-logo-form">
          <FormErrorAlert state={state} fieldLabels={{ fileId: "Logo file", alt: "Text alternative" }} />
          {canUpload ? (
            <FormField
              label={logo ? "Replace with a new logo" : "Upload a logo"}
              name="fileId"
              optional={Boolean(logo)}
              required={!logo}
              state={state}
              hint="An image (PNG, WebP or SVG with a transparent or white background works best). It is shown about 32 pixels high and at most 192 pixels wide, and goes into the media library as a public item."
            >
              {(control) => <FileUpload purpose="cms_media" name="fileId" id={control.id} errorId={control["aria-describedby"]} invalid={Boolean(control["aria-invalid"])} />}
            </FormField>
          ) : (
            <p className="text-sm text-muted-foreground">Uploading a logo also needs the media library permission. You can change the text alternative.</p>
          )}
          <FormField label="Text alternative" name="alt" optional state={state} hint={`What a screen reader says for the logo. Blank: “${BRAND.name}”.`}>
            <Input defaultValue={logo?.alt ?? ""} maxLength={LOGO_ALT_MAX} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            {canUpload || logo ? <SubmitButton pendingLabel="Saving…">{logo ? "Save logo" : "Use this logo"}</SubmitButton> : null}
            {logo ? (
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="outline">
                    Use the standard logo
                  </Button>
                }
                title="Use the standard logo again?"
                description="The website header and footer show the standard logo at once. The uploaded image stays in the media library."
                confirmLabel="Use the standard logo"
                onConfirm={() => removeSiteLogoAction({})}
                onSuccess={() => router.refresh()}
              />
            ) : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
