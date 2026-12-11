import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FeedTokenClaims } from "@/modules/office-calendar/tokens";

// Server-only neighbours: the switches, the rate limit, the request meta, the token reader and the feed itself.
vi.mock("@/modules/settings/feature-gate", () => ({ featureOff: vi.fn(async () => false) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/request", () => ({ getRequestMeta: vi.fn(async () => ({ ipHash: "network-1" })) }));
vi.mock("@/modules/office-calendar/tokens", () => ({ readFeedToken: vi.fn() }));
vi.mock("@/modules/office-calendar/service", () => ({ buildFeed: vi.fn(async () => "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n") }));

import { rateLimit } from "@/lib/rate-limit";
import { buildFeed } from "@/modules/office-calendar/service";
import { readFeedToken } from "@/modules/office-calendar/tokens";

import { GET } from "./route";

const FEED_ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
const claims = (version: number, pastCap = false): FeedTokenClaims => ({ feedId: FEED_ID, version, capAt: new Date("2027-12-01T00:00:00Z"), pastCap });
const read = (token: string) => GET(new Request(`http://localhost/api/v1/calendar/${token}.ics`), { params: Promise.resolve({ token: `${token}.ics` }) });

describe("GET /api/v1/calendar/<token>.ics", () => {
  beforeEach(() => {
    vi.mocked(rateLimit).mockReset().mockResolvedValue({ allowed: true, remaining: 10, resetAt: new Date(Date.now() + 60_000), count: 1 });
    vi.mocked(buildFeed).mockClear();
    vi.mocked(readFeedToken).mockReset();
  });

  it("counts reads per issued link, so an old copy never uses up the new link's reads", async () => {
    // The replaced copy (version 1) has used up its hour; the new link (version 2) has its own count.
    vi.mocked(rateLimit).mockImplementation(async (key: string) => ({ allowed: key !== `calendar-feed:${FEED_ID}:v1`, remaining: 0, resetAt: new Date(Date.now() + 60_000), count: 61 }));
    vi.mocked(readFeedToken).mockImplementation((raw) => (raw === "old.ics" ? claims(1) : claims(2)));

    const old = await read("old");
    expect(old.status).toBe(429);
    expect(old.headers.get("Retry-After")).toBeTruthy();

    const current = await read("new");
    expect(current.status).toBe(200);
    expect(current.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(current.headers.get("Cache-Control")).toBe("private, no-store");
    expect(vi.mocked(rateLimit).mock.calls.map(([key]) => key)).toContain(`calendar-feed:${FEED_ID}:v2`);
  });

  it("refuses a link past its 365 days before counting or reading anything", async () => {
    vi.mocked(readFeedToken).mockReturnValue(claims(3, true));
    const response = await read("expired");
    expect(response.status).toBe(404);
    expect(rateLimit).not.toHaveBeenCalled();
    expect(buildFeed).not.toHaveBeenCalled();
  });

  it("answers a forged or unreadable token with the same 404", async () => {
    vi.mocked(readFeedToken).mockReturnValue(null);
    const response = await read("forged");
    expect(response.status).toBe(404);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(rateLimit).not.toHaveBeenCalled();
  });
});
