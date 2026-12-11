import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";
import { issueFeedTokenWith } from "@/modules/office-calendar/tokens";

import { issueQueueLinkWith, issueTicketTokenWith, QUEUE_LINK_PURPOSES, queueLinkPath, readQueueLinkWith, readTicketTokenWith, ticketPath } from "./tokens";

const SECRET = "test-secret-for-queue-links-0123456789";
const OTHER_SECRET = "another-secret-for-queue-links-987654";
const DAY_ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
const TOKEN_ID = "7a1c2e3f-4b5d-4c6e-8f90-a1b2c3d4e5f6";
const DATE = "2026-12-11";
const MORNING = new Date("2026-12-11T04:00:00.000Z"); // 9:30 in India
const LAST_SECOND = new Date("2026-12-11T18:29:58.000Z");
const NEXT_DAY = new Date("2026-12-11T18:30:00.000Z"); // midnight in India

describe("display and door links", () => {
  it("reads its own link with the version, and is the same link for the same version", () => {
    const token = issueQueueLinkWith(SECRET, "display", DAY_ID, DATE, 3);
    expect(readQueueLinkWith(SECRET, "display", token, MORNING)).toEqual({ dayId: DAY_ID, version: 3 });
    expect(issueQueueLinkWith(SECRET, "display", DAY_ID, DATE, 3)).toBe(token);
    expect(issueQueueLinkWith(SECRET, "display", DAY_ID, DATE, 4)).not.toBe(token);
    expect(readQueueLinkWith(SECRET, "door", issueQueueLinkWith(SECRET, "door", DAY_ID, DATE, 1), MORNING)).toEqual({ dayId: DAY_ID, version: 1 });
  });

  it("ends with the queue's date (India time)", () => {
    const token = issueQueueLinkWith(SECRET, "door", DAY_ID, DATE, 1);
    expect(readQueueLinkWith(SECRET, "door", token, LAST_SECOND)).not.toBeNull();
    expect(readQueueLinkWith(SECRET, "door", token, NEXT_DAY)).toBeNull();
  });

  it("refuses the other purpose, a calendar link, another secret and tampering", () => {
    const display = issueQueueLinkWith(SECRET, "display", DAY_ID, DATE, 1);
    expect(readQueueLinkWith(SECRET, "door", display, MORNING)).toBeNull();
    expect(readTicketTokenWith(SECRET, display, MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", issueFeedTokenWith(SECRET, DAY_ID, MORNING, 1), MORNING)).toBeNull();
    expect(readQueueLinkWith(OTHER_SECRET, "display", display, MORNING)).toBeNull();
    const [body, signature] = display.split(".") as [string, string];
    const forged = Buffer.from(JSON.stringify({ s: DAY_ID, e: Math.floor(NEXT_DAY.getTime() / 1000) + 86_400 * 30 })).toString("base64url");
    expect(readQueueLinkWith(SECRET, "display", `${forged}.${signature}`, MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", `${body}.${signature.slice(0, -2)}xx`, MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", "", MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", null, MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", "a".repeat(600), MORNING)).toBeNull();
  });

  it("refuses a subject that is not a row id and version 0; lower-cases the id", () => {
    const expires = new Date("2026-12-11T18:29:59.000Z");
    expect(readQueueLinkWith(SECRET, "display", signTokenWith(SECRET, QUEUE_LINK_PURPOSES.display, "not-a-uuid", expires), MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", signTokenWith(SECRET, QUEUE_LINK_PURPOSES.display, DAY_ID, expires, 0), MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "display", signTokenWith(SECRET, QUEUE_LINK_PURPOSES.display, DAY_ID.toUpperCase(), expires, 2), MORNING)).toEqual({ dayId: DAY_ID, version: 2 });
  });

  it("builds the page paths with the token encoded", () => {
    expect(queueLinkPath("display", "a.b")).toBe("/queue-display/a.b");
    expect(queueLinkPath("door", "a/b")).toBe("/queue/a%2Fb");
    expect(ticketPath("x.y")).toBe("/queue/ticket/x.y");
  });
});

describe("ticket links", () => {
  it("reads its own token until the end of the day, and nothing else", () => {
    const ticket = issueTicketTokenWith(SECRET, TOKEN_ID, DATE);
    expect(readTicketTokenWith(SECRET, ticket, MORNING)).toEqual({ tokenId: TOKEN_ID });
    expect(readTicketTokenWith(SECRET, ticket, NEXT_DAY)).toBeNull();
    expect(readTicketTokenWith(OTHER_SECRET, ticket, MORNING)).toBeNull();
    expect(readQueueLinkWith(SECRET, "door", ticket, MORNING)).toBeNull();
    expect(readTicketTokenWith(SECRET, signTokenWith(SECRET, QUEUE_LINK_PURPOSES.ticket, "nope", NEXT_DAY), MORNING)).toBeNull();
  });
});
