/**
 * Skill video links (client-safe): which links are accepted and how they are embedded. YouTube (watch, youtu.be,
 * shorts), Vimeo and Google Drive files are shown in a player; other https links open in a new tab.
 */
import type { SkillVideoProvider } from "@/db/schema/skill-videos";

export type ParsedVideoLink = { url: string; provider: SkillVideoProvider; embedUrl: string | null };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** The cleaned link with its provider and player URL; null when it is not an https link. */
export function parseVideoLink(raw: string | null | undefined): ParsedVideoLink | null {
  const value = (raw ?? "").trim();
  if (!value || value.length > 500) return null;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  const url = u.toString();
  if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? u.pathname.slice(1).split("/")[0] : u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/embed/") || u.pathname.startsWith("/live/") ? u.pathname.split("/")[2] : u.searchParams.get("v");
    return { url, provider: "youtube", embedUrl: id && YT_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean).find((p) => /^\d{5,12}$/.test(p));
    return { url, provider: "vimeo", embedUrl: id ? `https://player.vimeo.com/video/${id}` : null };
  }
  if (host === "drive.google.com") {
    const id = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/)?.[1] ?? u.searchParams.get("id");
    return { url, provider: "drive", embedUrl: id && /^[A-Za-z0-9_-]{10,}$/.test(id) ? `https://drive.google.com/file/d/${id}/preview` : null };
  }
  return { url, provider: "other", embedUrl: null };
}

export const SKILL_VIDEO_STATUS_LABELS = { pending: "Waiting for review", approved: "Approved", rejected: "Not approved" } as const;
export const SKILL_VIDEO_STATUS_TONE = { pending: "warning", approved: "success", rejected: "neutral" } as const;
