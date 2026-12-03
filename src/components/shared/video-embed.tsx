import { ExternalLink } from "lucide-react";

import { parseVideoLink } from "@/modules/skill-videos/links";

/** A YouTube, Vimeo or Google Drive player for a video link; other links open in a new tab. */
export function VideoEmbed({ url, title }: { url: string; title: string }) {
  const link = parseVideoLink(url);
  if (link?.embedUrl) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
        <iframe src={link.embedUrl} title={title} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="size-full" />
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-strong underline-offset-4 hover:underline">
      Open the video
      <ExternalLink aria-hidden="true" className="size-4" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
