import { beforeEach, describe, expect, it, vi } from "vitest";

const { cookieJar, on } = vi.hoisted(() => ({ cookieJar: new Map<string, string>(), on: new Set<string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined) }),
}));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async (key: string) => on.has(key)) }));

import { prepLanguageMissing, resolvePrepLanguage } from "./i18n";

describe("prep guide language", () => {
  beforeEach(() => {
    cookieJar.clear();
    on.clear();
  });

  it("is English while the languages switch is off, whatever the link or cookie says", async () => {
    cookieJar.set("vsg_locale", "te");
    expect(await resolvePrepLanguage("te")).toEqual({ requested: "en", locale: "en", explicit: false, enabled: false });
    expect(await resolvePrepLanguage(undefined)).toEqual({ requested: "en", locale: "en", explicit: false, enabled: false });
  });

  it("takes ?lang first, then the saved language, then English", async () => {
    on.add("site.prep_guide_languages");
    expect(await resolvePrepLanguage("te")).toEqual({ requested: "te", locale: "te", explicit: true, enabled: true });
    // An explicit Odia or Arabic gives English: it does not fall through to the saved language.
    cookieJar.set("vsg_locale", "hi");
    expect(await resolvePrepLanguage("or")).toEqual({ requested: "or", locale: "en", explicit: true, enabled: true });
    // A value that is not a public language is ignored.
    expect(await resolvePrepLanguage("xx")).toEqual({ requested: "hi", locale: "hi", explicit: false, enabled: true });
    expect(await resolvePrepLanguage(undefined)).toEqual({ requested: "hi", locale: "hi", explicit: false, enabled: true });
  });

  it("gives English for a saved public-only language", async () => {
    on.add("site.prep_guide_languages");
    cookieJar.set("vsg_public_locale", "ar");
    expect(await resolvePrepLanguage(undefined)).toEqual({ requested: "ar", locale: "en", explicit: false, enabled: true });
  });

  it("writes the 'not yet available' note in the language asked for", () => {
    const te = prepLanguageMissing("te");
    expect(te).toContain("తెలుగు");
    expect(te).not.toContain("{language}");
    expect(prepLanguageMissing("hi")).toContain("हिन्दी");
  });
});
