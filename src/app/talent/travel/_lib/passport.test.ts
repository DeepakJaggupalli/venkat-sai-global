import { describe, expect, it } from "vitest";

import { passportCheck } from "./passport";

const today = "2026-12-04";

describe("passportCheck", () => {
  it("is unknown without an expiry date", () => {
    expect(passportCheck({ expiry: null, travelDate: "2027-01-10", today })).toBe("unknown");
    expect(passportCheck({ expiry: undefined, travelDate: null, today })).toBe("unknown");
    expect(passportCheck({ expiry: "", travelDate: null, today })).toBe("unknown");
  });

  it("is expired before today, and not on the expiry day itself", () => {
    expect(passportCheck({ expiry: "2026-12-03", travelDate: "2027-01-10", today })).toBe("expired");
    expect(passportCheck({ expiry: today, travelDate: null, today })).toBe("short");
  });

  it("is short when the passport ends within six months of the travel date", () => {
    expect(passportCheck({ expiry: "2027-07-09", travelDate: "2027-01-10", today })).toBe("short");
    expect(passportCheck({ expiry: "2027-05-01", travelDate: "2027-01-10", today })).toBe("short");
  });

  it("is ok at exactly six months after the travel date and later", () => {
    expect(passportCheck({ expiry: "2027-07-10", travelDate: "2027-01-10", today })).toBe("ok");
    expect(passportCheck({ expiry: "2030-01-01", travelDate: "2027-01-10", today })).toBe("ok");
  });

  it("counts from today when there is no travel date, or it has passed", () => {
    expect(passportCheck({ expiry: "2027-06-03", travelDate: null, today })).toBe("short");
    expect(passportCheck({ expiry: "2027-06-04", travelDate: null, today })).toBe("ok");
    expect(passportCheck({ expiry: "2027-06-04", travelDate: "2026-11-01", today })).toBe("ok");
  });

  it("clamps the six months to the end of a shorter month", () => {
    expect(passportCheck({ expiry: "2027-02-28", travelDate: "2026-08-31", today: "2026-08-01" })).toBe("ok");
    expect(passportCheck({ expiry: "2027-02-27", travelDate: "2026-08-31", today: "2026-08-01" })).toBe("short");
  });
});
