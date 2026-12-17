"use client";

import { Bookmark, Check, ChevronDown, Columns3 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { activeChips, type FilterChipSource } from "@/components/shared/filters";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STAFF_SAVED_FILTER_NAME_MAX, type StaffSavedFilter, type StaffTableDensity } from "@/db/schema/staff-table-views";
import { deleteFilterAction, renameFilterAction, saveDensityAction, saveFilterAction, saveHiddenColumnsAction } from "@/modules/table-views/actions";
import { tableTool, type TableToolDef } from "@/modules/table-views/registry";
import { filterQuery } from "@/modules/table-views/rules";
import type { TableView } from "@/modules/table-views/types";

const TRIGGER = "h-9 bg-card";

/**
 * Table tools of one Command Centre list, for the FilterBar `actions` slot: a "View" menu (columns to show, row
 * density) and a "Saved filters" menu (apply, save the current filters, rename, delete). Each part shows only while
 * its switch is on (the page passes the view from getTableView). Choices belong to the signed-in staff member.
 * `chips` (the same sources the page gives FilterChips) names the filters in the save dialog.
 */
export function TableViewMenu({ view, chips }: { view: TableView; chips?: FilterChipSource[] }) {
  const showView = view.columns.length > 0 || view.density !== null;
  return (
    <>
      {showView ? <ViewMenu view={view} /> : null}
      {view.savedFilters ? <SavedFiltersMenu view={view} filters={view.savedFilters} chips={chips ?? []} /> : null}
    </>
  );
}

function ViewMenu({ view }: { view: TableView }) {
  const [hidden, setHidden] = useState<string[]>(view.hiddenColumns);
  const [density, setDensity] = useState<StaffTableDensity | null>(view.density);
  const [, start] = useTransition();
  const hideable = view.columns.filter((c) => !c.required);

  const saveHidden = (next: string[]) => {
    setHidden(next);
    start(async () => {
      const result = await saveHiddenColumnsAction({ tableKey: view.key, hidden: next });
      if (!result.ok) {
        toast.error(result.error);
        setHidden(view.hiddenColumns);
      }
    });
  };

  const saveRows = (value: string) => {
    if (value !== "comfortable" && value !== "compact") return;
    setDensity(value);
    start(async () => {
      const result = await saveDensityAction({ tableKey: view.key, density: value });
      if (!result.ok) {
        toast.error(result.error);
        setDensity(view.density);
      }
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className={TRIGGER} data-testid="table-view-menu">
          <Columns3 aria-hidden="true" />
          View
          {hidden.length > 0 ? <span className="text-xs text-muted-foreground tabular-nums">({hidden.length} hidden)</span> : null}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-60 overflow-y-auto">
        {view.columns.length > 0 ? (
          <>
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            {view.columns.map((c) => (
              <DropdownMenuCheckboxItem
                key={c.id}
                checked={c.required || !hidden.includes(c.id)}
                disabled={c.required}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(checked) => saveHidden(checked ? hidden.filter((id) => id !== c.id) : [...hidden, c.id])}
              >
                {c.label}
                {c.required ? <span className="ml-auto text-xs text-muted-foreground">Always shown</span> : null}
              </DropdownMenuCheckboxItem>
            ))}
            {hidden.length > 0 && hideable.length > 0 ? <DropdownMenuItem onSelect={() => saveHidden([])}>Show all columns</DropdownMenuItem> : null}
          </>
        ) : null}
        {density ? (
          <>
            {view.columns.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>Rows</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={density} onValueChange={saveRows}>
              <DropdownMenuRadioItem value="comfortable" onSelect={(e) => e.preventDefault()}>
                Comfortable
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="compact" onSelect={(e) => e.preventDefault()}>
                Compact
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Dialog = { kind: "save" } | { kind: "rename"; filter: StaffSavedFilter } | { kind: "delete"; filter: StaffSavedFilter } | null;

function SavedFiltersMenu({ view, filters, chips }: { view: TableView; filters: StaffSavedFilter[]; chips: FilterChipSource[] }) {
  const def = tableTool(view.key);
  const searchParams = useSearchParams();
  const current = filterQuery(def, new URLSearchParams(searchParams.toString()));
  const [dialog, setDialog] = useState<Dialog>(null);
  const full = filters.length >= view.maxSaved;
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" className={TRIGGER} data-testid="saved-filters-menu">
            <Bookmark aria-hidden="true" />
            Saved filters
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto">
          <DropdownMenuLabel>
            Saved filters
            <span className="ml-1 font-normal text-muted-foreground tabular-nums">
              ({filters.length} of {view.maxSaved})
            </span>
          </DropdownMenuLabel>
          {filters.length === 0 ? <p className="px-2 py-1.5 text-sm text-muted-foreground">None yet. Choose filters, then save them here.</p> : null}
          {filters.map((f) => {
            const active = f.query === current;
            return (
              <DropdownMenuItem key={f.id} asChild>
                <Link href={`${def.path}?${f.query}`} aria-current={active ? "true" : undefined}>
                  {active ? <Check aria-hidden="true" /> : <span aria-hidden="true" className="size-4" />}
                  <span className="truncate">{f.name}</span>
                  {active ? <span className="sr-only"> (showing now)</span> : null}
                </Link>
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!current || full} onSelect={() => setDialog({ kind: "save" })}>
            Save current filters…
          </DropdownMenuItem>
          {!current ? <p className="px-2 pb-1.5 text-xs text-muted-foreground">Choose at least one filter to save.</p> : full ? <p className="px-2 pb-1.5 text-xs text-muted-foreground">Delete a saved filter to save a new one.</p> : null}
          {filters.length > 0 ? (
            <>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Rename…</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  {filters.map((f) => (
                    <DropdownMenuItem key={f.id} onSelect={() => setDialog({ kind: "rename", filter: f })}>
                      <span className="truncate">{f.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Delete…</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  {filters.map((f) => (
                    <DropdownMenuItem key={f.id} variant="destructive" onSelect={() => setDialog({ kind: "delete", filter: f })}>
                      <span className="truncate">{f.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={dialog?.kind === "save"}
        onOpenChange={close}
        title="Save current filters"
        description="Saved for you only, on this list. It keeps the filter choices, never the records."
        confirmLabel="Save"
        pendingLabel="Saving…"
        onConfirm={(fd) => saveFilterAction({ tableKey: view.key, name: String(fd.get("name") ?? ""), query: current })}
      >
        <NameField />
        <FilterPreview def={def} chips={chips} query={current} />
      </ConfirmDialog>

      <ConfirmDialog
        key={dialog?.kind === "rename" ? dialog.filter.id : "rename"}
        open={dialog?.kind === "rename"}
        onOpenChange={close}
        title="Rename saved filter"
        confirmLabel="Rename"
        pendingLabel="Saving…"
        onConfirm={(fd) => (dialog?.kind === "rename" ? renameFilterAction({ tableKey: view.key, id: dialog.filter.id, name: String(fd.get("name") ?? "") }) : false)}
      >
        <NameField defaultValue={dialog?.kind === "rename" ? dialog.filter.name : undefined} />
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={close}
        title={dialog?.kind === "delete" ? `Delete "${dialog.filter.name}"?` : "Delete saved filter?"}
        description="Only the saved filter goes. The list and its records do not change."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        variant="destructive"
        onConfirm={() => (dialog?.kind === "delete" ? deleteFilterAction({ tableKey: view.key, id: dialog.filter.id }) : false)}
      />
    </>
  );
}

function NameField({ defaultValue }: { defaultValue?: string }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Name</Label>
      <Input id={id} name="name" required maxLength={STAFF_SAVED_FILTER_NAME_MAX} defaultValue={defaultValue} autoComplete="off" placeholder="For example: Welders, Saudi, no CV yet" />
    </div>
  );
}

/** The filters the save keeps, as chips (option labels from the page's chip sources, else the raw value). */
function FilterPreview({ def, chips, query }: { def: TableToolDef; chips: FilterChipSource[]; query: string }) {
  const params = new URLSearchParams(query);
  const named = activeChips(chips, (key) => params.getAll(key));
  const covered = new Set(chips.map((c) => c.param));
  const rest = def.params.flatMap(({ param, label }) => (covered.has(param) ? [] : params.getAll(param).map((value) => ({ param, value, label, text: value }))));
  const items = [...named, ...rest];
  if (items.length === 0) return null;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium text-foreground">Filters it keeps</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((chip) => (
          <li key={`${chip.param}:${chip.value}`} className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs">
            <span className="text-muted-foreground">{chip.label}:</span>
            <span className="max-w-48 truncate font-medium text-foreground">{chip.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
