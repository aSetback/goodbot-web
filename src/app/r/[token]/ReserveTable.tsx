"use client";

import { useEffect, useMemo, useState } from "react";
import { refreshWowheadLinks } from "@/components/WowheadTooltips";
import { RemovePlayerButton } from "./RemovePlayerButton";
import { ReserveSelect } from "./ReserveSelect";

export type ReserveRow = {
  signupID: number;
  player: string;
  icons: { src: string; label: string }[];
  playerClass: string | null;
  mine: boolean;
  editable: boolean;
  removable: boolean;
  item: { id: number; name: string; url: string | null } | null;
  // When the reserve was entered or last changed; null without a reserve.
  changed: { at: number; label: string } | null;
};

type SortKey = "name" | "reserve" | "changed";

// The signed-in player's own signups stay pinned at the top; the rest sort by
// whichever header was clicked (click again to reverse). "None" sorts last.
export function ReserveTable({
  token,
  rows,
  items,
  reserveLimit,
}: {
  token: string;
  rows: ReserveRow[];
  items: { id: number; name: string; url: string | null; classes: string[] | null }[];
  reserveLimit: number;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [ascending, setAscending] = useState(true);

  const sorted = useMemo(() => {
    const compare = (a: ReserveRow, b: ReserveRow) => {
      if (a.mine !== b.mine) return a.mine ? -1 : 1;
      let result: number;
      if (sortKey === "reserve") {
        if (!a.item || !b.item) {
          // "None" always last, whichever direction
          if (a.item || b.item) return a.item ? -1 : 1;
          result = 0;
        } else {
          result = a.item.name.localeCompare(b.item.name, undefined, { sensitivity: "base" });
        }
      } else if (sortKey === "changed") {
        if (!a.changed || !b.changed) {
          if (a.changed || b.changed) return a.changed ? -1 : 1;
          result = 0;
        } else {
          result = a.changed.at - b.changed.at;
        }
      } else {
        result = 0;
      }
      if (result === 0) {
        result = a.player.localeCompare(b.player, undefined, { sensitivity: "base" });
        return sortKey === "name" && !ascending ? -result : result;
      }
      return ascending ? result : -result;
    };
    return [...rows].sort(compare);
  }, [rows, sortKey, ascending]);

  useEffect(() => {
    refreshWowheadLinks();
  }, [sorted]);

  const header = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => {
        if (sortKey === key) {
          setAscending(!ascending);
        } else {
          setSortKey(key);
          setAscending(true);
        }
      }}
      className="inline-flex items-center gap-1 font-medium hover:text-zinc-600 dark:hover:text-zinc-300"
    >
      {label}
      <span aria-hidden className="text-xs text-zinc-400">
        {sortKey === key ? (ascending ? "▲" : "▼") : "↕"}
      </span>
    </button>
  );

  return (
    <table className="w-full table-fixed text-left text-sm">
      <colgroup>
        <col className="w-[32%]" />
        <col className="w-[44%]" />
        <col className="w-[24%]" />
      </colgroup>
      <thead>
        <tr className="border-b border-zinc-200 dark:border-zinc-800">
          <th className="py-2" aria-sort={sortKey === "name" ? (ascending ? "ascending" : "descending") : "none"}>
            {header("name", "Name")}
          </th>
          <th className="py-2" aria-sort={sortKey === "reserve" ? (ascending ? "ascending" : "descending") : "none"}>
            {header("reserve", "Reserve")}
            {reserveLimit > 1 && <span className="font-normal"> - (Please select {reserveLimit})</span>}
          </th>
          <th className="py-2 pl-4" aria-sort={sortKey === "changed" ? (ascending ? "ascending" : "descending") : "none"}>
            {header("changed", "Last Changed")}
          </th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((row) => (
          <tr
            key={row.signupID}
            className={`border-b border-zinc-100 dark:border-zinc-900 ${row.mine ? "bg-amber-50/60 dark:bg-amber-950/20" : ""}`}
          >
            <td className={`truncate py-2 pr-4 ${row.mine ? "font-semibold" : ""}`}>
              {row.icons.length > 0 && (
                <span className="mr-2.5 inline-flex items-center gap-0.5 align-middle">
                  {row.icons.map((icon, index) => (
                    // eslint-disable-next-line @next/next/no-img-element -- external Discord CDN, not a local asset
                    <img key={`${icon.label}-${index}`} src={icon.src} alt={icon.label} title={icon.label} className="inline-block h-4 w-4 align-text-bottom" />
                  ))}
                </span>
              )}
              {row.player}
              {row.removable && <RemovePlayerButton token={token} signupID={row.signupID} player={row.player} />}
            </td>
            <td className="py-2">
              {row.editable ? (
                <ReserveSelect
                  token={token}
                  signupID={row.signupID}
                  currentItemID={row.item?.id ?? 0}
                  items={items}
                  playerClass={row.playerClass}
                />
              ) : row.item ? (
                row.item.url ? (
                  <a href={row.item.url} target="_blank" rel="noreferrer">
                    {row.item.name}
                  </a>
                ) : (
                  row.item.name
                )
              ) : (
                <span className="text-zinc-500">None</span>
              )}
            </td>
            <td className="py-2 pl-4 text-zinc-500">{row.changed?.label}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
