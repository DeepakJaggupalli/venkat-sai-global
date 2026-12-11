import { describe, expect, it } from "vitest";

import { DOCUMENT_REQUEST_ITEM_KINDS, DOCUMENT_REQUEST_ITEM_STATUSES } from "@/db/schema/document-requests";
import en from "@/i18n/messages/en/worker-documents.json";
import hi from "@/i18n/messages/hi/worker-documents.json";
import te from "@/i18n/messages/te/worker-documents.json";
import travelEn from "@/i18n/messages/en/worker-travel.json";

import { documentsLocale, documentsT, itemName, travelT, whatsappText } from "./i18n";
import { WHATSAPP_KINDS } from "./rules";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

describe("worker-documents catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, no empty strings and no exclamation marks", () => {
    for (const [name, map] of [
      ["en", en],
      ["hi", hi],
      ["te", te],
    ] as const) {
      const other: Record<string, string> = map;
      expect(Object.keys(other).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholders(other[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(other[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
        expect(other[key], `${name} ${key}`).not.toContain("!");
      }
    }
  });

  it("names every item status and has a link in every WhatsApp text", () => {
    for (const status of DOCUMENT_REQUEST_ITEM_STATUSES) expect(enMap[`item.status.${status}`], status).toBeTruthy();
    for (const kind of WHATSAPP_KINDS) expect(placeholders(enMap[`whatsapp.${kind}`]!), kind).toEqual(expect.arrayContaining(["code", "items", "link", "name"]));
  });

  it("never asks for money: fee words only in the 'we never charge' sentence, and no currency", () => {
    for (const [key, value] of Object.entries(enMap)) {
      expect(value, key).not.toMatch(/₹|\bRs\.?\s|\bINR\b|\$/);
      if (/\b(pay|paid|fees?|charges?)\b/i.test(value)) expect(value, key).toMatch(/never charge candidates/i);
    }
  });

  it("has a name for every document kind in worker-travel", () => {
    const travel: Record<string, string> = travelEn;
    for (const kind of DOCUMENT_REQUEST_ITEM_KINDS) expect(travel[`cvDoc.${kind}.name`], kind).toBeTruthy();
  });

  it("translates in an explicit language, falls back, and builds item names and messages", () => {
    expect(documentsT("en")("item.status.accepted")).toBe("Accepted");
    expect(documentsT("te")("item.status.accepted")).toBe(te["item.status.accepted"]);
    expect(documentsT("hi")("not.a.key")).toBe("not.a.key");
    expect(documentsLocale("hi")).toBe("hi");
    expect(documentsLocale("fr", "te")).toBe("te");
    expect(documentsLocale(undefined)).toBe("en");
    expect(itemName(travelT("en"), { kind: "certificate", title: "ITI welder" })).toBe("Certificate: ITI welder");
    expect(itemName(travelT("en"), { kind: "photo", title: null })).toBe(travelEn["cvDoc.photo.name"]);
    const text = whatsappText("first", "en", { name: "Ravi", code: "VSG-DRQ-000001", items: "Photo", date: "25 Dec 2026", link: "https://example.test/documents/t" });
    expect(text).toContain("Ravi");
    expect(text).toContain("VSG-DRQ-000001");
    expect(text).toContain("https://example.test/documents/t");
    expect(whatsappText("reminder", "te", { name: "Ravi", code: "C", items: "I", date: "D", link: "L" })).toContain("L");
  });
});
