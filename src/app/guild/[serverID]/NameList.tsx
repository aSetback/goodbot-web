"use client";

import { useState } from "react";
import { addNames, removeEntry, type NameListKind } from "./actions";
import { useAction } from "./useAction";

export function NameList({
  serverID,
  kind,
  entries,
  characterNames,
  addLabel,
  emptyText,
}: {
  serverID: string;
  kind: NameListKind;
  entries: { id: number; name: string }[];
  characterNames: string[];
  addLabel: string;
  emptyText: string;
}) {
  const [name, setName] = useState("");
  const { error, isPending, run } = useAction();
  const listed = new Set(entries.map((e) => e.name.toLowerCase()));

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addNames(serverID, kind, name),
            () => setName("")
          );
        }}
      >
        <input
          list="guild-characters"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Character name, or several with commas"
          aria-label="Character name"
          className="w-80 max-w-full rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-amber-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
        >
          {addLabel}
        </button>
        <datalist id="guild-characters">
          {characterNames
            .filter((n) => !listed.has(n.toLowerCase()))
            .map((n) => (
              <option key={n} value={n} />
            ))}
        </datalist>
      </form>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {entries.length === 0 ? (
        <p className="text-sm text-zinc-500">{emptyText}</p>
      ) : (
        <ul className="flex flex-wrap gap-2 text-sm">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-2 rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700"
            >
              <strong>{entry.name}</strong>
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => removeEntry(serverID, entry.id))}
                aria-label={`Remove ${entry.name}`}
                className="text-xs text-red-600 hover:underline disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
