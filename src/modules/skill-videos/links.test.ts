import { describe, expect, it } from "vitest";

import { parseVideoLink } from "./links";

describe("skill video links", () => {
  it("turns YouTube links into privacy-friendly players", () => {
    expect(parseVideoLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(parseVideoLink("https://youtu.be/dQw4w9WgXcQ")?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(parseVideoLink("https://youtube.com/shorts/dQw4w9WgXcQ")?.provider).toBe("youtube");
  });

  it("supports Vimeo and Google Drive files", () => {
    expect(parseVideoLink("https://vimeo.com/123456789")?.embedUrl).toBe("https://player.vimeo.com/video/123456789");
    expect(parseVideoLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")?.embedUrl).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview");
  });

  it("keeps other https links as plain links and refuses the rest", () => {
    expect(parseVideoLink("https://example.com/video.mp4")).toMatchObject({ provider: "other", embedUrl: null });
    expect(parseVideoLink("http://youtu.be/dQw4w9WgXcQ")).toBeNull();
    expect(parseVideoLink("javascript:alert(1)")).toBeNull();
    expect(parseVideoLink("not a link")).toBeNull();
  });
});
