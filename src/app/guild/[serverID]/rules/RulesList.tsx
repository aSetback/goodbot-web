"use client";

import { useState } from "react";
import { useAction } from "../useAction";
import { deleteRuleSet, restoreRuleSetVersion, saveRuleSet } from "./actions";
import { MAX_RULES_LENGTH, MAX_RULES_NAME_LENGTH } from "./limits";

export type RuleSetVersion = {
  id: number;
  name: string;
  rules: string;
  deleted: boolean;
  time: string;
  by: string | null;
};
export type RuleSet = {
  id: number;
  name: string;
  rules: string;
  time: string;
  by: string | null;
  versions: RuleSetVersion[]; // newest first; empty until the first change
};

const primary =
  "rounded-full bg-amber-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-50";
const secondary =
  "rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const link = "text-sm text-amber-600 hover:underline disabled:opacity-50";
const danger = "text-sm text-red-600 hover:underline disabled:opacity-50 dark:text-red-400";
const field = "rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700";

const savedBy = (item: { time: string; by: string | null }) => `${item.time}${item.by ? ` by ${item.by}` : ""}`;

export function RulesList({
  serverID,
  current,
  deleted,
}: {
  serverID: string;
  current: RuleSet[];
  deleted: RuleSet[];
}) {
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      {adding ? (
        <div className="rounded border border-zinc-200 p-4 dark:border-zinc-800">
          <RulesForm serverID={serverID} onClose={() => setAdding(false)} />
        </div>
      ) : (
        <button type="button" className={`${primary} self-start`} onClick={() => setAdding(true)}>
          Add rules
        </button>
      )}

      {current.length === 0 ? (
        <p className="text-sm text-zinc-500">No rules yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {current.map((ruleSet) => (
            <RuleSetCard key={ruleSet.id} serverID={serverID} ruleSet={ruleSet} />
          ))}
        </ul>
      )}

      {deleted.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Deleted rules ({deleted.length})</summary>
          <ul className="mt-3 flex flex-col gap-3">
            {deleted.map((ruleSet) => (
              <li key={ruleSet.id} className="flex flex-col gap-3 rounded border border-zinc-200 p-4 dark:border-zinc-800">
                <div>
                  <h2 className="font-medium break-words">{ruleSet.name}</h2>
                  <p className="text-xs text-zinc-500">Deleted {savedBy(ruleSet)}</p>
                </div>
                <VersionList
                  serverID={serverID}
                  versions={ruleSet.versions.filter((v) => !v.deleted)}
                  currentRules={null}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function RuleSetCard({ serverID, ruleSet }: { serverID: string; ruleSet: RuleSet }) {
  const [open, setOpen] = useState<"edit" | "history" | "delete" | null>(null);
  const { error, isPending, run } = useAction();
  const toggle = (panel: typeof open) => setOpen(open === panel ? null : panel);

  return (
    <li className="flex flex-col gap-3 rounded border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-medium break-words">{ruleSet.name}</h2>
          <p className="text-xs text-zinc-500">Updated {savedBy(ruleSet)}</p>
        </div>
        <div className="flex gap-4">
          <button type="button" className={link} disabled={isPending} onClick={() => toggle("edit")}>
            Edit
          </button>
          <button type="button" className={link} aria-expanded={open === "history"} onClick={() => toggle("history")}>
            History ({Math.max(1, ruleSet.versions.length)})
          </button>
          <button type="button" className={danger} disabled={isPending} onClick={() => toggle("delete")}>
            Delete
          </button>
        </div>
      </div>

      {open === "delete" && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Delete these rules? Raids set to use them won&rsquo;t post any. You can restore them later.</span>
          <button
            type="button"
            className={secondary}
            disabled={isPending}
            onClick={() => run(() => deleteRuleSet(serverID, ruleSet.id))}
          >
            Delete rules
          </button>
          <button type="button" className={link} disabled={isPending} onClick={() => setOpen(null)}>
            Cancel
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {open === "edit" ? (
        <RulesForm serverID={serverID} ruleSet={ruleSet} onClose={() => setOpen(null)} />
      ) : (
        <RulesText rules={ruleSet.rules} />
      )}

      {open === "history" && (
        <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
          {ruleSet.versions.length > 1 ? (
            <VersionList serverID={serverID} versions={ruleSet.versions} currentRules={ruleSet.rules} />
          ) : (
            <p className="text-sm text-zinc-500">No earlier versions yet. Every change from now on is kept here.</p>
          )}
        </div>
      )}
    </li>
  );
}

function RulesText({ rules }: { rules: string }) {
  return (
    <p className="max-h-60 overflow-y-auto text-sm break-words whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
      {rules}
    </p>
  );
}

function VersionList({
  serverID,
  versions,
  currentRules,
}: {
  serverID: string;
  versions: RuleSetVersion[];
  currentRules: string | null; // null when the rules are deleted
}) {
  const { error, isPending, run } = useAction();

  return (
    <div className="flex flex-col gap-2">
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <ul className="flex flex-col gap-2">
        {versions.map((version, i) => {
          const isCurrent = currentRules !== null && i === 0;
          return (
            <li key={version.id}>
              <details>
                <summary className="cursor-pointer text-sm break-words">
                  {savedBy(version)}
                  <span className="text-zinc-500">
                    {" · "}
                    {version.name}
                    {version.deleted && " · deleted"}
                    {isCurrent && " · current"}
                  </span>
                </summary>
                <div className="mt-2 ml-4 flex flex-col items-start gap-2">
                  <RulesText rules={version.rules} />
                  {version.rules !== currentRules && (
                    <button
                      type="button"
                      className={secondary}
                      disabled={isPending}
                      onClick={() => run(() => restoreRuleSetVersion(serverID, version.id))}
                    >
                      {currentRules === null ? "Restore these rules" : "Use this version"}
                    </button>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RulesForm({ serverID, ruleSet, onClose }: { serverID: string; ruleSet?: RuleSet; onClose: () => void }) {
  const [name, setName] = useState(ruleSet?.name ?? "");
  const [rules, setRules] = useState(ruleSet?.rules ?? "");
  const { error, isPending, run } = useAction();
  const length = rules.trim().length;
  const tooLong = length > MAX_RULES_LENGTH;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveRuleSet(serverID, ruleSet?.id ?? null, name, rules), onClose);
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_RULES_NAME_LENGTH}
          required
          className={`${field} max-w-sm`}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Rules
        <textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={12} required className={field} />
      </label>
      <p className={`text-xs ${tooLong ? "text-red-600 dark:text-red-400" : "text-zinc-500"}`}>
        {length} of {MAX_RULES_LENGTH} characters, the most Discord allows in one message
      </p>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" className={primary} disabled={isPending || tooLong}>
          Save
        </button>
        <button type="button" className={secondary} disabled={isPending} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
