import { DateRangeFilter, FilterBar, FilterSelect, SearchInput } from "@/components/shared/filters";
import { DOCUMENT_KIND_LABELS, ISSUED_DOCUMENT_KINDS } from "@/modules/documents/content";
import { PRINT_SECTIONS, type PrintSectionKey } from "@/modules/print-centre/registry";
import { PRINT_SEARCH_MAX } from "@/modules/print-centre/schemas";

/**
 * Filters of the print centre (all in the URL): search, section, dates and, while certificates and letters are shown,
 * the document kind. `defaultLabel` names the default dates shown while no dates are picked.
 */
export function PrintFilters({ sections, showKind, defaultLabel }: { sections: readonly PrintSectionKey[]; showKind: boolean; defaultLabel: string }) {
  return (
    <FilterBar
      label="Filter papers"
      paramKeys={["q", "section", "from", "to", "kind"]}
      search={<SearchInput label="Search papers" placeholder="Code, title, course or venue" maxLength={PRINT_SEARCH_MAX} />}
    >
      <FilterSelect
        param="section"
        label="Section"
        allLabel="All sections"
        options={PRINT_SECTIONS.filter((s) => sections.includes(s.key)).map((s) => ({ value: s.key, label: s.title }))}
      />
      <DateRangeFilter label="Dates" presets={["today"]} emptyLabel={defaultLabel} />
      {showKind ? <FilterSelect param="kind" label="Document kind" allLabel="Every kind" options={ISSUED_DOCUMENT_KINDS.map((k) => ({ value: k, label: DOCUMENT_KIND_LABELS[k] }))} /> : null}
    </FilterBar>
  );
}
