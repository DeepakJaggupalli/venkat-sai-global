"use client";

import { useEffect, useState } from "react";

import { StaffCommandPalette } from "./command-palette";
import { StaffSearchButton } from "./search-button";

export type StaffSearchHostProps = {
  permissions: readonly string[];
  features: readonly string[];
  perGroup: number;
  minChars: number;
};

/** Text fields where Ctrl+K belongs to the field (for example a link shortcut in an editor), not to the palette. */
const TEXT_FIELD = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/**
 * Command Centre top bar tool: the Search button and the Ctrl+K / Cmd+K shortcut, both opening the staff search
 * palette. The admin layout renders it only while admin.global_search and admin.command_palette are on.
 */
export function StaffSearchHost(props: StaffSearchHostProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && !target.closest("[data-staff-search-palette]") && target.closest(TEXT_FIELD)) return;
      event.preventDefault();
      setOpen((wasOpen) => !wasOpen);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <StaffSearchButton onOpen={() => setOpen(true)} expanded={open} />
      <StaffCommandPalette open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}
