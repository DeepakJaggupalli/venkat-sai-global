"use client";

import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

/**
 * Command Centre top bar button that opens the staff search palette (also Ctrl+K or Cmd+K). The dialog returns focus
 * to the element that had it, so closing the palette lands back on this button.
 */
export function StaffSearchButton({ onOpen, expanded }: { onOpen: () => void; expanded: boolean }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-keyshortcuts="Control+K Meta+K"
      data-testid="staff-search-button"
      className="h-10 gap-2 rounded-full px-3 text-muted-foreground hover:text-navy sm:min-w-36 sm:justify-start"
    >
      <Search aria-hidden />
      {/* Visible on wider screens; screen readers always hear "Search". */}
      <span className="sr-only sm:not-sr-only">Search</span>
      <KbdGroup aria-hidden className="ml-auto hidden md:inline-flex">
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </KbdGroup>
    </Button>
  );
}
