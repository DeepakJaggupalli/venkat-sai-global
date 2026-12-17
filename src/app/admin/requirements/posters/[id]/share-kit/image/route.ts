import { logger } from "@/lib/logger";
import { requireStaff } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { shareKitImageSizeSchema, shareKitPosterIdSchema } from "@/modules/share-kit/schemas";
import { getShareKitPoster } from "@/modules/share-kit/service";
import { renderSocialImage } from "@/modules/social/images";

/**
 * GET /admin/requirements/posters/<id>/share-kit/image?size=square|story|landscape — the poster padded (never cropped)
 * to the size, as a JPEG download. Made on request and never stored. Read-only, so no CSRF check; content.view and
 * a published requirement poster, as the share kit page.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await requireStaff("content.view");
  if (await featureOff("site.requirements", "social.share_kit")) return new Response("Not found", { status: 404 });
  const id = shareKitPosterIdSchema.safeParse((await params).id);
  const size = shareKitImageSizeSchema.safeParse(new URL(request.url).searchParams.get("size"));
  if (!id.success) return new Response("Not found", { status: 404 });
  if (!size.success) return new Response("Choose a size: square, story or landscape.", { status: 400 });

  const poster = await getShareKitPoster(ctx, id.data);
  if (!poster?.imageFileId) return new Response("Not found", { status: 404 });

  let bytes: Buffer;
  try {
    bytes = await renderSocialImage(poster.imageFileId, size.data);
  } catch (error) {
    logger.warn("Share kit picture could not be made", { error, size: size.data });
    return new Response("The picture could not be made right now. Please try again in a few minutes.", { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
  const filename = `${poster.slug.replace(/[^a-z0-9-]/g, "").slice(0, 80) || "poster"}-${size.data}.jpg`;
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
