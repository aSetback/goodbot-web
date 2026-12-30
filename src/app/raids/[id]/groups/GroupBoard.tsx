"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ClassRoleEmoji } from "@/lib/botInternalApi";
import {
  BENCH,
  POSITIONS,
  POSITION_LETTER,
  checkDispels,
  checkKeys,
  checkOfficers,
  checkRules,
  dispelGaps,
  nameMatcher,
  positionOf,
  suggestGroups,
  type GroupRule,
} from "@/lib/groupSuggest";
import {
  saveGroupChanges,
  postSavedGroups,
  getGroupExport,
  type GroupAssignment,
  type GroupExport,
} from "./actions";

export type BoardPlayer = {
  signupID: number;
  name: string;
  class: string | null;
  role: string | null;
  confirmed: boolean;
  reserveItems: number[];
  group: number; // 0 = unassigned, BENCH = bench
};

// WoW class colors, like the guild's old spreadsheet.
const CLASS_COLORS: Record<string, string> = {
  warrior: "#C69B6D",
  paladin: "#F48CBA",
  hunter: "#AAD372",
  rogue: "#FFF468",
  priest: "#FFFFFF",
  shaman: "#0070DD",
  mage: "#3FC7EB",
  warlock: "#8788EE",
  druid: "#FF7C0A",
  dk: "#C41E3A",
  monk: "#00FF98",
  dh: "#A330C9",
  evoker: "#33937F",
};
const LIGHT_TEXT = new Set(["shaman", "dk", "dh", "evoker"]);

function classKey(klass: string | null): string {
  const k = (klass ?? "").toLowerCase().replace(/\s/g, "");
  if (k === "deathknight") return "dk";
  if (k === "demonhunter") return "dh";
  return k;
}

function emojiUrl(emoji: ClassRoleEmoji | undefined): string | null {
  return emoji ? `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? "gif" : "png"}` : null;
}

const MAX_GROUPS = 8;
const MAX_UNDO = 50;

// A few extra sign-ups (up to a quarter of a group) go to the bench; more than
// that start another group.
function defaultGroupCount(players: BoardPlayer[], groupSize: number): number {
  const saved = Math.max(0, ...players.filter((p) => p.group !== BENCH).map((p) => p.group));
  const full = Math.floor(players.length / groupSize);
  const count = saved || (players.length % groupSize > groupSize / 4 ? full + 1 : full);
  return Math.min(MAX_GROUPS, Math.max(1, count));
}

export function GroupBoard({
  raidID,
  players,
  rules,
  officers,
  keyHolders,
  needDispels,
  defaultGroupSize,
  emojis,
  canPost,
  softreserve,
}: {
  raidID: number;
  players: BoardPlayer[];
  rules: GroupRule[];
  officers: string[];
  keyHolders: string[]; // empty when the raid needs no key
  needDispels: boolean;
  defaultGroupSize: number;
  emojis: Record<string, ClassRoleEmoji>;
  canPost: boolean;
  softreserve: boolean;
}) {
  const [assignment, setAssignment] = useState(() => new Map(players.map((p) => [p.signupID, p.group])));
  const [groupCount, setGroupCount] = useState(() => defaultGroupCount(players, defaultGroupSize));
  const [groupSize, setGroupSize] = useState(defaultGroupSize);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<{ assignment: Map<number, number>; groupCount: number }[]>([]);
  // What the server has, as far as this page knows.
  const [saved, setSaved] = useState(assignment);
  // Players in the save that is running now, if any.
  const [sending, setSending] = useState<Set<number> | null>(null);
  const isSaving = sending !== null;
  // The changes that failed to save; they are retried on the next change or
  // when asked, not in a loop.
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [exports, setExports] = useState<Record<number, GroupExport>>({});
  const [isPending, startTransition] = useTransition();

  const groupOf = (id: number) => {
    const g = assignment.get(id) ?? 0;
    return g > groupCount && g !== BENCH ? 0 : g;
  };

  // Fresh data from the server (every save returns some): take over groups
  // someone else changed, except for players with an unsaved move here or in the running save.
  const [seenPlayers, setSeenPlayers] = useState(players);
  if (players !== seenPlayers) {
    setSeenPlayers(players);
    const theirs = players.filter((p) => p.group !== (saved.get(p.signupID) ?? 0));
    if (theirs.length) {
      const nextSaved = new Map(saved);
      const nextAssignment = new Map(assignment);
      for (const p of theirs) {
        const untouched = groupOf(p.signupID) === (saved.get(p.signupID) ?? 0) && !sending?.has(p.signupID);
        if (untouched) nextAssignment.set(p.signupID, p.group);
        nextSaved.set(p.signupID, p.group);
      }
      setSaved(nextSaved);
      setAssignment(nextAssignment);
      setGroupCount(Math.max(groupCount, ...theirs.filter((p) => p.group !== BENCH).map((p) => p.group)));
    }
  }

  const changes: GroupAssignment[] = players
    .map((p) => ({ signupID: p.signupID, group: groupOf(p.signupID) }))
    .filter((c) => c.group !== (saved.get(c.signupID) ?? 0));
  const changesKey = changes.map((c) => `${c.signupID}:${c.group}`).join(",");

  // Auto-save: one save at a time. Changes made meanwhile are sent together
  // by the next one.
  const saveNow = useRef<() => void>(() => {});
  useEffect(() => {
    saveNow.current = async () => {
      setSending(new Set(changes.map((c) => c.signupID)));
      setFailedKey(null);
      let error: string | undefined;
      try {
        error = (await saveGroupChanges(raidID, changes)).error;
      } catch (err) {
        error = err instanceof Error ? err.message : "Something went wrong.";
      }
      if (error) {
        setFailedKey(changesKey);
        setStatus({ kind: "error", text: `Not saved: ${error}` });
      } else {
        setSaved((prev) => {
          const next = new Map(prev);
          for (const c of changes) next.set(c.signupID, c.group);
          return next;
        });
        setStatus((prev) => (prev?.kind === "error" ? null : prev));
      }
      setSending(null);
    };
  });
  useEffect(() => {
    if (changesKey && !isSaving && changesKey !== failedKey) saveNow.current();
  }, [changesKey, isSaving, failedKey]);

  // Changes made while a save was still running would be lost on leaving.
  const unsent = useRef<GroupAssignment[]>([]);
  useEffect(() => {
    unsent.current = changes;
  });
  useEffect(
    () => () => {
      if (unsent.current.length) void saveGroupChanges(raidID, unsent.current);
    },
    [raidID]
  );
  const hasUnsaved = changes.length > 0;
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);

  const sortPlayers = (list: BoardPlayer[]) =>
    list.slice().sort(
      (a, b) =>
        POSITIONS.indexOf(positionOf(a.role, a.class)) - POSITIONS.indexOf(positionOf(b.role, b.class)) ||
        classKey(a.class).localeCompare(classKey(b.class)) ||
        a.name.localeCompare(b.name)
    );

  const columns = [0, ...Array.from({ length: groupCount }, (_, i) => i + 1), BENCH];
  const members = (group: number) => sortPlayers(players.filter((p) => groupOf(p.signupID) === group));
  const effective = new Map(players.map((p) => [p.signupID, groupOf(p.signupID)]));
  const warnings = [
    ...checkRules(players, effective, rules),
    ...checkOfficers(players, effective, officers),
    ...checkKeys(players, effective, keyHolders),
    ...(needDispels ? checkDispels(players, effective) : []),
  ];
  const isOfficer = nameMatcher(officers);
  const hasKey = nameMatcher(keyHolders);
  const confirmedCount = players.filter((p) => p.confirmed).length;

  function update(next: Map<number, number>, nextCount = groupCount) {
    setUndoStack((prev) => [...prev, { assignment, groupCount }].slice(-MAX_UNDO));
    setAssignment(next);
    setGroupCount(nextCount);
    setStatus(null);
    setExports({});
  }

  function undo() {
    const last = undoStack.at(-1);
    if (!last) return;
    setUndoStack(undoStack.slice(0, -1));
    setAssignment(last.assignment);
    setGroupCount(last.groupCount);
    setSelected(null);
    setStatus(null);
    setExports({});
  }

  function move(signupID: number, group: number) {
    setSelected(null);
    if (groupOf(signupID) === group) return;
    const next = new Map(assignment);
    next.set(signupID, group);
    update(next);
  }

  function suggest() {
    // With "Confirmed only", everyone else is left unassigned, to add by hand.
    const pool = confirmedOnly && confirmedCount ? players.filter((p) => p.confirmed) : players;
    const { assignment: suggested } = suggestGroups(pool, groupCount, rules, officers, groupSize, keyHolders, needDispels);
    update(suggested);
  }

  function post() {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await postSavedGroups(raidID);
        setStatus(
          result.error
            ? { kind: "error", text: result.error }
            : { kind: "ok", text: "Groups posted to the raid channel." }
        );
      } catch (err) {
        setStatus({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong." });
      }
    });
  }

  function loadExport(group: number) {
    startTransition(async () => {
      try {
        const ids = players.filter((p) => groupOf(p.signupID) === group).map((p) => p.signupID);
        const result = await getGroupExport(raidID, group, ids);
        if ("error" in result) {
          setStatus({ kind: "error", text: result.error });
          return;
        }
        setExports((prev) => ({ ...prev, [group]: result }));
      } catch (err) {
        setStatus({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong." });
      }
    });
  }

  const button =
    "rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
  const primary =
    "rounded-full bg-amber-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-50";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          Groups
          <input
            type="number"
            min={1}
            max={MAX_GROUPS}
            value={groupCount}
            onChange={(e) => {
              const n = Math.min(MAX_GROUPS, Math.max(1, Number(e.target.value) || 1));
              if (n !== groupCount) update(assignment, n);
            }}
            className="w-16 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          Players per group
          <input
            type="number"
            min={1}
            max={40}
            value={groupSize}
            onChange={(e) => setGroupSize(Math.min(40, Math.max(1, Number(e.target.value) || 1)))}
            className="w-16 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          />
        </label>
        <span className="text-sm text-zinc-500">
          {players.length} signed up · {confirmedCount} confirmed · room for {groupCount * groupSize}
        </span>
        <label
          className={`flex items-center gap-2 text-sm ${confirmedCount ? "" : "opacity-50"}`}
          title={confirmedCount ? undefined : "No one is confirmed for this raid yet"}
        >
          <input
            type="checkbox"
            checked={confirmedOnly && confirmedCount > 0}
            disabled={!confirmedCount}
            onChange={(e) => setConfirmedOnly(e.target.checked)}
          />
          Confirmed only
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={button} disabled={isPending} onClick={suggest}>
            Suggest groups
          </button>
          <button type="button" className={button} disabled={isPending} onClick={() => update(new Map())}>
            Clear
          </button>
          <button type="button" className={button} disabled={isPending || !undoStack.length} onClick={undo}>
            Undo
          </button>
          {canPost && (
            <button type="button" className={primary} disabled={isPending || isSaving || hasUnsaved} onClick={post}>
              Post to Discord
            </button>
          )}
        </div>
      </div>

      <p className="text-sm text-zinc-500">
        Drag players between groups, or click a player and then click the group to move them to.
        &ldquo;Suggest groups&rdquo;{" "}
        {confirmedOnly && confirmedCount > 0
          ? "places only confirmed players and leaves everyone else unassigned, for you to add."
          : "puts sign-ups that don\u2019t fit on the bench, unconfirmed players first, then the latest."}
        {confirmedCount > 0 && " ✓ marks a confirmed player."}
        {officers.length > 0 && " A star marks an officer."}
        {keyHolders.length > 0 && " 🔑 marks a Barrow Deeps key."}
        {softreserve && " A red dot means no soft reserve yet."}{" "}
        <span aria-live="polite" className={failedKey ? "font-medium text-red-600 dark:text-red-400" : "font-medium"}>
          {failedKey ? "Not saved." : hasUnsaved || isSaving ? "Saving…" : "All changes saved."}
        </span>
      </p>
      {status && (
        <p className={status.kind === "ok" ? "text-sm text-green-600" : "text-sm text-red-600 dark:text-red-400"}>
          {status.text}
          {failedKey && (
            <button type="button" className="ml-2 underline" onClick={() => setFailedKey(null)}>
              Try again
            </button>
          )}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(240px, 1fr))` }}>
        {columns.map((group) => {
          const list = members(group);
          if (group === 0 && list.length === 0) return null;
          const counts = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<string, number>;
          list.forEach((p) => counts[positionOf(p.role, p.class)]++);
          const exp = exports[group];
          const noDispel = needDispels && group > 0 && group !== BENCH && list.length > 0 ? dispelGaps(list).missing : [];
          return (
            <div
              key={group}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = Number(e.dataTransfer.getData("text/plain"));
                if (id) move(id, group);
              }}
              onClick={() => selected !== null && move(selected, group)}
              className={`flex flex-col rounded border p-2 ${
                selected !== null ? "cursor-pointer border-amber-500" : "border-zinc-200 dark:border-zinc-800"
              }`}
            >
              <div className="mb-2 flex items-baseline justify-between px-1">
                <span className="font-medium">
                  {group === 0 ? "Unassigned" : group === BENCH ? "Bench" : `Group ${group}`}
                </span>
                <span className="text-xs text-zinc-500">
                  {list.length} · {POSITIONS.map((p) => `${POSITION_LETTER[p]}${counts[p]}`).join(" ")}
                </span>
              </div>
              {noDispel.length > 0 && (
                <p className="mb-2 px-1 text-xs font-medium text-red-600 dark:text-red-400">
                  Can&rsquo;t dispel: {noDispel.join(", ")}
                </p>
              )}
              <ul className="flex min-h-10 flex-col gap-px">
                {list.map((p) => {
                  const ck = classKey(p.class);
                  const pos = positionOf(p.role, p.class);
                  const classIcon = emojiUrl(emojis[ck]);
                  const roleIcon = emojiUrl(emojis[(p.role ?? "").toLowerCase()]);
                  return (
                    <li
                      key={p.signupID}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(p.signupID))}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(selected === p.signupID ? null : p.signupID);
                      }}
                      title={`${p.class ?? "unknown class"} · ${p.role ?? "unknown role"}${
                        p.confirmed ? " · confirmed" : ""
                      }${softreserve ? ` · ${p.reserveItems.length} reserve${p.reserveItems.length === 1 ? "" : "s"}` : ""}`}
                      style={{
                        backgroundColor: CLASS_COLORS[ck] ?? "#d4d4d8",
                        color: LIGHT_TEXT.has(ck) ? "#fff" : "#111",
                      }}
                      className={`flex cursor-grab items-center gap-1.5 px-2 py-0.5 text-sm ${
                        selected === p.signupID ? "outline-2 outline-offset-1 outline-amber-500" : ""
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- Discord CDN */}
                      {classIcon && <img src={classIcon} alt="" className="h-4 w-4" />}
                      {/* eslint-disable-next-line @next/next/no-img-element -- Discord CDN */}
                      {roleIcon && <img src={roleIcon} alt="" className="h-4 w-4" />}
                      <span className="truncate">{p.name}</span>
                      {p.confirmed && (
                        <span className="shrink-0 text-xs font-bold" title="Confirmed" role="img" aria-label="Confirmed">
                          ✓
                        </span>
                      )}
                      {isOfficer(p.name) && (
                        <span className="shrink-0 text-xs" title="Officer" aria-label="Officer">
                          ★
                        </span>
                      )}
                      {hasKey(p.name) && (
                        <span className="shrink-0 text-xs" title="Has a Barrow Deeps key" role="img" aria-label="Key">
                          🔑
                        </span>
                      )}
                      {softreserve && p.reserveItems.length === 0 && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-red-600 ring-1 ring-white/70"
                          title="No soft reserve"
                        />
                      )}
                      <span className="ml-auto font-mono text-xs font-semibold">{POSITION_LETTER[pos]}</span>
                    </li>
                  );
                })}
              </ul>
              {group > 0 && group !== BENCH && list.length > 0 && (
                <div className="mt-2 flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                  {!exp ? (
                    <button type="button" className="text-left text-xs text-amber-600 hover:underline" disabled={isPending} onClick={() => loadExport(group)}>
                      Invite macro{softreserve ? " / Gargul soft reserves" : ""}
                    </button>
                  ) : (
                    <ExportPanel exp={exp} softreserve={softreserve} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span>{label}</span>
        <button
          type="button"
          className="text-amber-600 hover:underline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            } catch {
              // clipboard unavailable -- the text is still selectable below
            }
          }}
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <textarea
        readOnly
        value={value}
        rows={3}
        onFocus={(e) => e.target.select()}
        className="w-full resize-y rounded border border-zinc-300 bg-transparent p-1 font-mono text-[11px] dark:border-zinc-700"
      />
    </div>
  );
}

function ExportPanel({ exp, softreserve }: { exp: GroupExport; softreserve: boolean }) {
  return (
    <>
      {exp.macros.map((macro, i) => (
        <CopyBox key={i} label={exp.macros.length > 1 ? `Invite macro ${i + 1}/${exp.macros.length}` : "Invite macro"} value={macro} />
      ))}
      {softreserve &&
        (exp.gargul ? (
          <CopyBox label={`Gargul import (${exp.reserveCount} reserves) — /gl softres → Import`} value={exp.gargul} />
        ) : (
          <p className="text-xs text-zinc-500">No soft reserves in this group.</p>
        ))}
      {exp.skipped.length > 0 && (
        <p className="text-xs text-zinc-500">Skipped (no item ID on file): {exp.skipped.join(", ")}</p>
      )}
    </>
  );
}
