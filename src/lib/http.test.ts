import { describe, expect, it } from "vitest";

import { toCsv } from "./http";

const one = (value: unknown) => toCsv([{ v: value }], [{ key: "v", header: "Value" }]).split("\r\n")[1];

describe("toCsv", () => {
  it("keeps plain negative numbers numeric (losses stay numbers in spreadsheets)", () => {
    expect(one("-2500.00")).toBe("-2500.00");
    expect(one("-5")).toBe("-5");
    expect(one(-12.5)).toBe("-12.5");
  });

  it("still neutralises anything that could run as a formula", () => {
    expect(one("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(one("+cmd")).toBe("'+cmd");
    expect(one("-2+3+cmd|calc")).toBe("'-2+3+cmd|calc");
    expect(one("-1e5")).toBe("'-1e5");
    expect(one("@x")).toBe("'@x");
    expect(one("\tx")).toBe("'\tx");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(one('Say "hi", then go')).toBe('"Say ""hi"", then go"');
    expect(one("two\nlines")).toBe('"two\nlines"');
  });

  it("writes headers, empty cells and dates", () => {
    const csv = toCsv(
      [
        { a: new Date("2026-12-01T10:00:00.000Z"), b: null },
        { a: undefined, b: 0 },
      ],
      [
        { key: "a", header: "When" },
        { key: "b", header: "Count" },
      ],
    );
    expect(csv).toBe("When,Count\r\n2026-12-01T10:00:00.000Z,\r\n,0");
  });
});
