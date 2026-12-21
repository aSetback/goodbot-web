"use client";

import { useState, useTransition } from "react";
import { addGroupRule, deleteGroupRule, type ActionResult } from "./actions";

type Rule = { id: number; kind: "together" | "apart"; playerA: string; playerB: string };

// The guild's standing rules for "Suggest groups" -- shared by every raid in
// this Discord server.
export function GroupRules({ raidID, rules, playerNames }: { raidID: number; rules: Rule[]; playerNames: string[] }) {
  const [kind, setKind] = useState<"together" | "apart">("together");
  const [playerA, setPlayerA] = useState("");
  const [playerB, setPlayerB] = useState("");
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

  const input =
    "w-40 rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700";

  return (
    <section className="flex flex-col gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
      <div>
        <h2 className="text-lg font-semibold">Group rules</h2>
        <p className="text-sm text-zinc-500">
          Apply to every raid in this server. &ldquo;Suggest groups&rdquo; follows them, and the board warns when a
          group breaks one. Players are matched by character name.
        </p>
      </div>

      {rules.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-center gap-3">
              <span>
                <strong>{rule.playerA}</strong> and <strong>{rule.playerB}</strong>{" "}
                {rule.kind === "together" ? "go together" : "are kept apart"}
              </span>
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => deleteGroupRule(raidID, rule.id))}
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
            () => addGroupRule(raidID, kind, playerA, playerB),
            () => {
              setPlayerA("");
              setPlayerB("");
            }
          );
        }}
      >
        <input list="group-rule-players" value={playerA} onChange={(e) => setPlayerA(e.target.value)} placeholder="Player" className={input} />
        <span className="text-sm">and</span>
        <input list="group-rule-players" value={playerB} onChange={(e) => setPlayerB(e.target.value)} placeholder="Player" className={input} />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as "together" | "apart")}
          className="rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
        >
          <option value="together">go together</option>
          <option value="apart">are kept apart</option>
        </select>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Add rule
        </button>
        <datalist id="group-rule-players">
          {[...new Set(playerNames)].sort().map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </form>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}
