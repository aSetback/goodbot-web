"use client";

import { useState, useTransition } from "react";
import { addPlayer } from "./actions";

export function AddPlayerForm({
  token,
  characters,
  defaultName,
}: {
  token: string;
  characters: string[];
  defaultName: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await addPlayer(token, name);
          if (result.error) setError(result.error);
          else setName("");
        });
      }}
    >
      <label htmlFor="player" className="text-sm text-zinc-500">
        Character name
      </label>
      <div className="flex gap-2">
        <input
          id="player"
          list="my-characters"
          value={name}
          maxLength={40}
          required
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className="w-64 min-w-0 rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <datalist id="my-characters">
          {characters.map((character) => (
            <option key={character} value={character} />
          ))}
        </datalist>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-amber-600 px-5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
        >
          Add
        </button>
      </div>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </form>
  );
}
