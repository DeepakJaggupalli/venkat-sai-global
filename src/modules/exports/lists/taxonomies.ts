import "server-only";

import { asc } from "drizzle-orm";
import { z } from "zod";

import { TAXONOMIES, TAXONOMY_KINDS, type TaxonomyKind } from "@/app/admin/settings/taxonomies/_lib/config";
import { db } from "@/db";
import { countries, currencies, educationLevels, industries, jobCategories, languages, qualificationTypes, skills, states } from "@/db/schema";
import type { XlsxCellValue } from "@/lib/xlsx-export";

import type { ExportSheet } from "../http";

/**
 * The reference lists of Settings as an export centre list (exports.list_taxonomies; settings.view, as the lists' own
 * CSV download). `kind` picks the list (countries by default; anything else answers 400). Columns and values are the
 * list's import file (same headers, yes/no, parent slugs), so a CSV from here can be edited and imported again.
 * Reference data only, no personal data.
 */

export const taxonomyExportFiltersSchema = z.object({ kind: z.enum(TAXONOMY_KINDS).default(TAXONOMY_KINDS[0]) });
export type TaxonomyExportFilters = z.output<typeof taxonomyExportFiltersSchema>;

type Row = Record<string, unknown>;

const yn = (v: unknown) => (v === true ? "yes" : v === false ? "no" : "");

/** Rows keyed by the list's field names (the same reads and order as the lists' own CSV download). */
async function taxonomyRows(kind: TaxonomyKind): Promise<Row[]> {
  switch (kind) {
    case "countries":
      return (await db.select().from(countries).orderBy(asc(countries.sortOrder), asc(countries.name))).map((r) => ({ ...r, isActive: yn(r.isActive), isDestination: yn(r.isDestination) }));
    case "states":
      return (await db.select().from(states).orderBy(asc(states.countryCode), asc(states.name))).map((r) => ({ ...r, isActive: yn(r.isActive) }));
    case "languages":
      return (await db.select().from(languages).orderBy(asc(languages.sortOrder), asc(languages.name))).map((r) => ({ ...r, isActive: yn(r.isActive), isUiLocale: yn(r.isUiLocale) }));
    case "currencies":
      return (await db.select().from(currencies).orderBy(asc(currencies.code))).map((r) => ({ ...r, isActive: yn(r.isActive) }));
    case "industries": {
      const all = await db.select().from(industries).orderBy(asc(industries.sortOrder), asc(industries.name));
      const slugById = new Map(all.map((r) => [r.id, r.slug]));
      return all.map((r) => ({ ...r, parentSlug: r.parentId ? (slugById.get(r.parentId) ?? "") : "", isActive: yn(r.isActive) }));
    }
    case "job-categories": {
      const [all, inds] = await Promise.all([
        db.select().from(jobCategories).orderBy(asc(jobCategories.sortOrder), asc(jobCategories.name)),
        db.select({ id: industries.id, slug: industries.slug }).from(industries),
      ]);
      const slugById = new Map(all.map((r) => [r.id, r.slug]));
      const industrySlug = new Map(inds.map((r) => [r.id, r.slug]));
      return all.map((r) => ({
        ...r,
        parentSlug: r.parentId ? (slugById.get(r.parentId) ?? "") : "",
        industrySlug: r.industryId ? (industrySlug.get(r.industryId) ?? "") : "",
        isActive: yn(r.isActive),
      }));
    }
    case "skills":
      return (await db.select().from(skills).orderBy(asc(skills.name))).map((r) => ({ ...r, synonyms: r.synonyms.join(" | "), isActive: yn(r.isActive) }));
    case "education-levels":
      return (await db.select().from(educationLevels).orderBy(asc(educationLevels.rank))).map((r) => ({ ...r, isActive: yn(r.isActive) }));
    case "qualification-types":
      return (await db.select().from(qualificationTypes).orderBy(asc(qualificationTypes.name))).map((r) => ({ ...r, isActive: yn(r.isActive) }));
  }
}

function cell(value: unknown): XlsxCellValue {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "string") return value;
  return value instanceof Date ? value : String(value);
}

export async function taxonomyExportSheet(kind: TaxonomyKind): Promise<ExportSheet<Row>> {
  const cfg = TAXONOMIES[kind];
  const rows = await taxonomyRows(kind);
  return {
    title: `Reference list: ${cfg.title}`,
    filters: [],
    filterValues: { kind },
    rows,
    total: rows.length,
    columns: cfg.csv.map(([header, field]) => ({ header, value: (r: Row) => cell(r[field]) })),
  };
}
