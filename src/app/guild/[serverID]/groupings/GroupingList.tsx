"use client";

import { useState } from "react";
import { addGrouping, removeEntry } from "../actions";
import { useAction } from "../useAction";

type Grouping = { id: number; kind: "together" | "apart"; playerA: string; playerB: string };

export function GroupingList({
  serverID,
  groupings,
  characterNames,
}: {
  serverID: string;
  groupings: Grouping[];
  characterNames: string[];
}) {
  const [kind, setKind] = useState<Grouping["kind"]>("together");
  const [playerA, setPlayerA] = useState("");
  const [playerB, setPlayerB] = useState("");
  const { error, isPending, run } = useAction();

  const input = "w-48 rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700";

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addGrouping(serverID, kind, playerA, playerB),
            () => {
              setPlayerA("");
              setPlayerB("");
            }
          );
        }}
      >
        <input list="guild-characters" value={playerA} onChange={(e) => setPlayerA(e.target.value)} placeholder="Player" aria-label="First player" className={input} />
        <span className="text-sm">and</span>
        <input list="guild-characters" value={playerB} onChange={(e) => setPlayerB(e.target.value)} placeholder="Player" aria-label="Second player" className={input} />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as Grouping["kind"])}
          aria-label="Grouping type"
          className="rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="together">go together</option>
          <option value="apart">are kept apart</option>
        </select>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-amber-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
        >
          Add grouping
        </button>
        <datalist id="guild-characters">
          {characterNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </form>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {groupings.length === 0 ? (
        <p className="text-sm text-zinc-500">No groupings yet.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {groupings.map((g) => (
            <li key={g.id} className="flex items-center gap-3">
              <span>
                <strong>{g.playerA}</strong> and <strong>{g.playerB}</strong>{" "}
                {g.kind === "together" ? "go together" : "are kept apart"}
              </span>
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => removeEntry(serverID, g.id))}
                aria-label={`Remove ${g.playerA} and ${g.playerB}`}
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
