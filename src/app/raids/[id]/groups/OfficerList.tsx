"use client";

import { useState, useTransition } from "react";
import { addOfficer, deleteGroupRule, type ActionResult } from "./actions";

// The guild's officers -- shared by every raid in this Discord server.
// "Suggest groups" puts at least one of them in each group.
export function OfficerList({
  raidID,
  officers,
  playerNames,
}: {
  raidID: number;
  officers: { id: number; name: string }[];
  playerNames: string[];
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) {
          setError(result.error);
          return;
        }
        after?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    });
  }

  const listed = new Set(officers.map((o) => o.name.toLowerCase()));
  const signedUp = new Set(playerNames.map((n) => n.toLowerCase()));

  return (
    <section className="flex flex-col gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
      <div>
        <h2 className="text-lg font-semibold">Officers</h2>
        <p className="text-sm text-zinc-500">
          Applies to every raid in this server. &ldquo;Suggest groups&rdquo; puts at least one officer in each group,
          and the board warns when a group has none. Officers are matched by character name, so add alts too.
        </p>
      </div>

      {officers.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {officers.map((officer) => (
            <li
              key={officer.id}
              className="flex items-center gap-2 rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700"
            >
              <strong>{officer.name}</strong>
              {!signedUp.has(officer.name.toLowerCase()) && (
                <span className="text-xs text-zinc-500">not signed up</span>
              )}
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => deleteGroupRule(raidID, officer.id))}
                aria-label={`Remove ${officer.name}`}
                className="text-xs text-red-600 hover:underline disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addOfficer(raidID, name),
            () => setName("")
          );
        }}
      >
        <input
          list="officer-players"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Character name"
          aria-label="Officer character name"
          className="w-40 rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Add officer
        </button>
        <datalist id="officer-players">
          {[...new Set(playerNames)]
            .filter((n) => !listed.has(n.toLowerCase()))
            .sort()
            .map((n) => (
              <option key={n} value={n} />
            ))}
        </datalist>
      </form>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}
