"use client";

import { useState, useTransition } from "react";
import { removePlayer } from "./actions";

export function RemovePlayerButton({ token, signupID, player }: { token: string; signupID: number; player: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        disabled={isPending}
        aria-label={`Remove ${player}`}
        title={`Remove ${player} and their reserve`}
        onClick={() =>
          startTransition(async () => {
            setError((await removePlayer(token, signupID)).error ?? null);
          })
        }
        className="ml-2 text-xs text-zinc-400 hover:text-red-600 disabled:opacity-50"
      >
        ✕
      </button>
      {error && <span className="ml-2 text-xs font-normal text-red-600">{error}</span>}
    </>
  );
}
