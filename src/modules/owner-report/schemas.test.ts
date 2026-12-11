import { describe, expect, it } from "vitest";

import { DEDICATED_GROUPS } from "@/app/admin/settings/_lib/catalog";
import { SETTINGS } from "@/config/settings";

import { emailSettingsSchema, MAX_EMAIL_RECIPIENTS } from "./schemas";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("emailSettingsSchema", () => {
  it("accepts the email off with nobody chosen", () => {
    expect(emailSettingsSchema.parse({})).toEqual({ enabled: false, userIds: [] });
  });

  it("needs someone while the email is on", () => {
    expect(emailSettingsSchema.safeParse({ enabled: "on" }).success).toBe(false);
    expect(emailSettingsSchema.parse({ enabled: "on", userIds: uuid(1) })).toEqual({ enabled: true, userIds: [uuid(1)] });
  });

  it("removes repeated people and allows at most 20", () => {
    expect(emailSettingsSchema.parse({ enabled: "on", userIds: [uuid(1), uuid(1), uuid(2)] }).userIds).toEqual([uuid(1), uuid(2)]);
    const twenty = Array.from({ length: MAX_EMAIL_RECIPIENTS }, (_, i) => uuid(i));
    expect(emailSettingsSchema.safeParse({ userIds: twenty }).success).toBe(true);
    expect(emailSettingsSchema.safeParse({ userIds: [...twenty, uuid(99)] }).success).toBe(false);
  });

  it("rejects ids that are not uuids", () => {
    expect(emailSettingsSchema.safeParse({ userIds: ["not-a-user"] }).success).toBe(false);
  });
});

describe("settings", () => {
  it("keeps both settings in the dedicated Owner report group (never on the settings home)", () => {
    expect(SETTINGS["owner_report.email_enabled"].group).toBe("Owner report");
    expect(SETTINGS["owner_report.email_user_ids"].group).toBe("Owner report");
    expect(DEDICATED_GROUPS["Owner report"]?.href).toBe("/admin/reports/weekly/email");
  });
});
