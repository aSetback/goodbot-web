"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { refreshWowheadLinks } from "@/components/WowheadTooltips";

// url: an optional Wowhead link, so hovering an option shows its tooltip.
// classes: the classes the item is meant for (armor type, tier token), or null
// for anyone -- see lib/itemClasses.ts.
type Item = { id: number; name: string; url?: string | null; classes?: string[] | null };

// A select-style dropdown with a search box at the top: type part of an item
// name to filter the list, arrow keys to move, Enter to pick, Escape to close.
// value 0 means "None". With a playerClass, items meant for other classes are
// hidden unless "Show all armor types" is ticked.
export function ItemPicker({
  items,
  value,
  onChange,
  disabled,
  playerClass,
}: {
  items: Item[];
  value: number;
  onChange: (itemID: number) => void;
  disabled?: boolean;
  playerClass?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listID = useId();

  const canFilter = Boolean(playerClass) && items.some((item) => item.classes?.length);
  const visible = useMemo(
    () =>
      canFilter && !showAll
        ? items.filter((item) => !item.classes?.length || item.classes.includes(playerClass!))
        : items,
    [items, canFilter, showAll, playerClass]
  );

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q ? visible.filter((item) => item.name.toLowerCase().includes(q)) : visible;
    return q ? matches : [{ id: 0, name: "None" }, ...matches];
  }, [visible, query]);

  const selected = items.find((item) => item.id === value);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onDocMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  useEffect(() => {
    if (open) refreshWowheadLinks();
  }, [open, options]);

  const openPicker = () => {
    setQuery("");
    const index = Math.max(0, [{ id: 0 }, ...visible].findIndex((item) => item.id === value));
    setActive(index);
    setOpen(true);
  };

  const pick = (itemID: number) => {
    setOpen(false);
    if (itemID !== value) onChange(itemID);
  };

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPicker())}
        className="flex w-full items-center justify-between gap-2 rounded border border-zinc-300 bg-white px-2 py-1 text-left text-sm disabled:cursor-not-allowed disabled:border-dashed disabled:bg-zinc-100 disabled:text-zinc-400 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:disabled:bg-zinc-950 dark:disabled:text-zinc-600"
      >
        <span className={`truncate ${selected ? "" : "text-zinc-500"}`}>{selected?.name ?? "None"}</span>
        <span aria-hidden className="text-xs text-zinc-400">▾</span>
      </button>

      {open && (
        <div className="absolute z-20 mt-1 w-full min-w-64 rounded border border-zinc-300 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          <input
            ref={searchRef}
            type="text"
            value={query}
            placeholder="Search items…"
            role="combobox"
            aria-controls={listID}
            aria-expanded
            aria-activedescendant={options[active] ? `${listID}-${options[active].id}` : undefined}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, options.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (options[active]) pick(options[active].id);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            className="w-full border-b border-zinc-200 bg-transparent px-2 py-1.5 text-sm outline-none dark:border-zinc-800"
          />
          {canFilter && (
            <label className="flex cursor-pointer items-center gap-2 border-b border-zinc-200 px-2 py-1.5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={showAll}
                onChange={(event) => {
                  setShowAll(event.target.checked);
                  setActive(0);
                  searchRef.current?.focus();
                }}
              />
              Show all armor types
            </label>
          )}
          <ul ref={listRef} id={listID} role="listbox" className="max-h-64 overflow-y-auto py-1 text-sm">
            {options.length === 0 && <li className="px-2 py-1 text-zinc-500">No matching items</li>}
            {options.map((item, index) => (
              <li
                key={item.id}
                id={`${listID}-${item.id}`}
                role="option"
                aria-selected={item.id === value}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(item.id);
                }}
                className={`cursor-pointer px-2 py-1 ${index === active ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${item.id === value ? "font-semibold" : ""} ${item.id === 0 ? "text-zinc-500" : ""}`}
              >
                {item.url ? (
                  <a href={item.url} onClick={(event) => event.preventDefault()} className="pointer-events-auto">
                    {item.name}
                  </a>
                ) : (
                  item.name
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
