import "server-only";

import type { MetadataRoute } from "next";

import { featureForPath } from "@/config/feature-paths";
import { BRAND, DEFAULT_SEO } from "@/config/site";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

import { PWA_SHORT_NAME_MAX } from "./constants";

/** Path of the maskable icon (src/app/maskable-icon/route.tsx). */
export const MASKABLE_ICON_PATH = "/maskable-icon";

/** Shortcuts of the installed app (long-press the icon), English like the manifest; each only while its page is on. */
const SHORTCUTS = [
  { name: "Jobs", description: "Open jobs abroad", url: "/jobs" },
  { name: "Send CV", description: "Send your CV to our office", url: "/send-cv" },
  { name: "Worker tools", description: "Free tools for workers", url: WORKER_TOOLS_PATH },
] as const;

/** The web app manifest as it was before site.app_shortcuts (also the answer on any error). Keep it unchanged. */
export function previousManifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.shortName,
    description: DEFAULT_SEO.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#FFFFFF",
    lang: "en-IN",
    categories: ["business", "education", "productivity"],
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
    // Android (installed app): Share -> Venkat Sai Global on a photo or document in Gallery, Files or WhatsApp.
    // POST /share routes staff with poster permissions to "Post requirement" and everyone else to /share/choose
    // ("Send as my CV" / "Post a job requirement"); docs/REQUIREMENT_POSTERS.md. iOS has no share targets.
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "file",
            accept: [
              "image/*",
              "application/pdf",
              ".doc",
              ".docx",
              "application/msword",
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ],
          },
        ],
      },
    },
  };
}

/**
 * The manifest. While site.app_shortcuts is on it adds a stable `id`, the maskable icon (fits round and squircle
 * masks), shortcuts to the pages that are on, and the short name under the icon from pwa.short_name when set.
 * Off: previousManifest() exactly.
 */
export async function appManifest(): Promise<MetadataRoute.Manifest> {
  const base = previousManifest();
  const on = await enabledFeatures();
  if (!on.has("site.app_shortcuts")) return base;
  const shortName = String(await getSetting("pwa.short_name")).trim();
  const allowed = (href: string) => {
    const key = featureForPath(href);
    return !key || on.has(key);
  };
  return {
    id: "/",
    ...base,
    short_name: shortName && shortName.length <= PWA_SHORT_NAME_MAX ? shortName : base.short_name,
    icons: [...(base.icons ?? []), { src: MASKABLE_ICON_PATH, sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: SHORTCUTS.filter((s) => allowed(s.url)).map((s) => ({ ...s, icons: [{ src: "/icon", sizes: "512x512", type: "image/png" }] })),
  };
}
