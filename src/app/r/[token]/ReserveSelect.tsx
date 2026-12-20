"use client";

import { useState, useTransition } from "react";
import { ItemPicker } from "@/components/ItemPicker";
import { saveReserve } from "./actions";

export function ReserveSelect({
  token,
  signupID,
  currentItemID,
  items,
  playerClass,
}: {
  token: string;
  signupID: number;
  currentItemID: number;
  items: { id: number; name: string; url?: string | null; classes?: string[] | null }[];
  playerClass?: string | null;
}) {
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(currentItemID);
  const [error, setError] = useState<string | null>(null);
  const selectedUrl = items.find((item) => item.id === value)?.url;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ItemPicker
            items={items}
            playerClass={playerClass}
            value={value}
            disabled={isPending}
            onChange={(itemID) => {
              const previous = value;
              setValue(itemID);
              setError(null);
              startTransition(async () => {
                try {
                  await saveReserve(token, signupID, itemID);
                } catch (err) {
                  setValue(previous);
                  setError(err instanceof Error ? err.message : "Couldn't save that reserve.");
                }
              });
            }}
          />
        </div>
        {selectedUrl && (
          <a
            href={selectedUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="View on Wowhead"
            title="View on Wowhead"
            className="shrink-0 text-xs text-zinc-500 hover:text-zinc-700"
          >
            ⓘ
          </a>
        )}
      </div>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
