"use server";

import { deflateSync } from "zlib";
import { Op } from "sequelize";
import { revalidatePath } from "next/cache";
import { sequelize } from "@/lib/db";
import { Raid, Signup, Character, RaidGroup, RaidGroupRule, RaidReserve, ReserveItem } from "@/lib/models";
import { postRaidGroups } from "@/lib/botInternalApi";
import { hasRaidChannel } from "@/lib/noChannel";
import { requireRaidAccess } from "@/lib/requireRaidAccess";
import { BENCH, inviteMacros } from "@/lib/groupSuggest";

async function loadRaid(raidID: number) {
  const raid = await Raid.findByPk(raidID);
  if (!raid) {
    throw new Error("Raid not found.");
  }
  const discordId = await requireRaidAccess(raid);
  return { raid, discordId };
}

// Only "yes" sign-ups of this raid can be put in a group.
async function raidSignupIDs(raidID: number, signupIDs: number[]): Promise<Set<number>> {
  if (!signupIDs.length) return new Set();
  const signups = await Signup.findAll({
    where: { raidID, signup: "yes", id: { [Op.in]: signupIDs } },
    attributes: ["id"],
  });
  return new Set(signups.map((s) => Number(s.id)));
}

export type GroupAssignment = { signupID: number; group: number };

// Next.js hides a thrown server-action error's message in production (the
// page only sees "Minified React error"), so the actions the page calls
// return { error } instead.
export type ActionResult = { error?: string };

async function attempt(action: () => Promise<void>): Promise<ActionResult> {
  try {
    await action();
    return {};
  } catch (err) {
    console.error("Groups action failed", err);
    const message = err instanceof Error ? err.message : String(err);
    return { error: message.replace(/^Bot internal API error \d+ on [^:]+: /, "Discord said: ") };
  }
}

export async function saveRaidGroups(raidID: number, assignments: GroupAssignment[]): Promise<ActionResult> {
  return attempt(() => storeRaidGroups(raidID, assignments));
}

async function storeRaidGroups(raidID: number, assignments: GroupAssignment[]) {
  const { raid } = await loadRaid(raidID);
  const valid = await raidSignupIDs(raid.id, assignments.map((a) => Number(a.signupID)));
  const rows = assignments
    .filter((a) => valid.has(Number(a.signupID)) && Number.isInteger(a.group) && ((a.group >= 1 && a.group <= 20) || a.group === BENCH))
    .map((a) => ({ raidID: String(raid.id), signupID: Number(a.signupID), groupNumber: a.group }));

  await sequelize.transaction(async (transaction) => {
    await RaidGroup.destroy({ where: { raidID: raid.id }, transaction });
    if (rows.length) await RaidGroup.bulkCreate(rows, { transaction });
  });
  revalidatePath(`/raids/${raidID}/groups`);
}

export async function saveAndPostRaidGroups(raidID: number, assignments: GroupAssignment[]): Promise<ActionResult> {
  return attempt(async () => {
    const { raid } = await loadRaid(raidID);
    if (!hasRaidChannel(raid)) {
      throw new Error("This raid has no Discord channel to post to.");
    }
    await storeRaidGroups(raidID, assignments);
    await postRaidGroups(raid.id);
  });
}

export async function addGroupRule(raidID: number, kind: string, playerA: string, playerB: string): Promise<ActionResult> {
  return attempt(() => storeGroupRule(raidID, kind, playerA, playerB));
}

async function storeGroupRule(raidID: number, kind: string, playerA: string, playerB: string) {
  const { raid, discordId } = await loadRaid(raidID);
  const a = playerA.trim();
  const b = playerB.trim();
  if (kind !== "together" && kind !== "apart") throw new Error("Unknown rule type.");
  if (!a || !b) throw new Error("Enter both players.");
  if (a.toLowerCase() === b.toLowerCase()) throw new Error("Pick two different players.");
  await RaidGroupRule.create({ guildID: String(raid.guildID), kind, playerA: a, playerB: b, memberID: discordId });
  revalidatePath(`/raids/${raidID}/groups`);
}

// Officers are stored as "officer" rows of the rules table; remove one with
// deleteGroupRule.
export async function addOfficer(raidID: number, name: string): Promise<ActionResult> {
  return attempt(async () => {
    const { raid, discordId } = await loadRaid(raidID);
    const officer = name.trim();
    if (!officer) throw new Error("Enter a character name.");
    if (officer.length > 255) throw new Error("That name is too long.");
    const existing = await RaidGroupRule.findAll({ where: { guildID: raid.guildID, kind: "officer" } });
    if (existing.some((row) => row.playerA.toLowerCase() === officer.toLowerCase())) {
      throw new Error(`${officer} is already on the list.`);
    }
    await RaidGroupRule.create({
      guildID: String(raid.guildID),
      kind: "officer",
      playerA: officer,
      playerB: "",
      memberID: discordId,
    });
    revalidatePath(`/raids/${raidID}/groups`);
  });
}

export async function deleteGroupRule(raidID: number, ruleID: number): Promise<ActionResult> {
  return attempt(async () => {
    const { raid } = await loadRaid(raidID);
    await RaidGroupRule.destroy({ where: { id: ruleID, guildID: raid.guildID } });
    revalidatePath(`/raids/${raidID}/groups`);
  });
}

const GARGUL_CLASSES: Record<string, string> = {
  dk: "death knight", deathknight: "death knight", "death knight": "death knight",
  dh: "demon hunter", demonhunter: "demon hunter", "demon hunter": "demon hunter",
  druid: "druid", hunter: "hunter", mage: "mage", paladin: "paladin", priest: "priest",
  rogue: "rogue", shaman: "shaman", warlock: "warlock", warrior: "warrior", evoker: "evoker", monk: "monk",
};

export type GroupExport = { macros: string[]; gargul: string | null; reserveCount: number; skipped: string[] };

// Invite macros and a Gargul soft-reserve import for one group, built from
// the sign-ups currently in that column (saved or not). The Gargul string is
// the same shape as the bot's /gargul (functions/reserves.js gargulExport).
export async function getGroupExport(
  raidID: number,
  group: number,
  signupIDs: number[]
): Promise<GroupExport | { error: string }> {
  try {
    return await buildGroupExport(raidID, group, signupIDs);
  } catch (err) {
    console.error("Group export failed", err);
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function buildGroupExport(raidID: number, group: number, signupIDs: number[]): Promise<GroupExport> {
  const { raid } = await loadRaid(raidID);
  const valid = await raidSignupIDs(raid.id, signupIDs.map(Number));
  const signups = await Signup.findAll({
    where: { raidID: raid.id, id: { [Op.in]: [...valid] } },
    include: [{ model: Character, as: "character" }],
    order: [["id", "ASC"]],
  });
  const macros = inviteMacros(signups.map((s) => s.character?.name ?? s.player));

  if (!raid.softreserve || !signups.length) {
    return { macros, gargul: null, reserveCount: 0, skipped: [] };
  }

  const reserves = await RaidReserve.findAll({
    where: { raidID: raid.id, signupID: { [Op.in]: signups.map((s) => s.id) } },
    include: [{ model: ReserveItem, as: "item" }],
  });
  const signupByID = new Map(signups.map((s) => [Number(s.id), s]));
  const byPlayer = new Map<string, { name: string; class: string; note: string; plusOnes: number; items: { id: number }[] }>();
  const skipped = new Set<string>();
  let reserveCount = 0;
  for (const reserve of reserves) {
    const signup = signupByID.get(Number(reserve.signupID));
    if (!signup || !reserve.item) continue;
    const itemID = parseInt(reserve.item.itemID ?? "", 10);
    if (!itemID || itemID <= 0) {
      skipped.add(reserve.item.name);
      continue;
    }
    const name = signup.player.charAt(0).toUpperCase() + signup.player.slice(1).toLowerCase();
    if (!byPlayer.has(name)) {
      const klass = GARGUL_CLASSES[(signup.character?.class ?? "").toLowerCase().trim()] ?? "priest";
      byPlayer.set(name, { name, class: klass, note: "", plusOnes: 0, items: [] });
    }
    byPlayer.get(name)!.items.push({ id: itemID });
    reserveCount++;
  }
  if (!reserveCount) {
    return { macros, gargul: null, reserveCount: 0, skipped: [...skipped] };
  }

  const now = Math.floor(Date.now() / 1000);
  const data = {
    metadata: {
      id: `goodbot-${raid.id}-g${group}`,
      url: "",
      discordUrl: "",
      createdAt: Math.floor(new Date(raid.createdAt).getTime() / 1000) || 0,
      updatedAt: now,
      raidStartsAt: 0,
      hidden: false,
    },
    softreserves: [...byPlayer.values()],
    // Gargul iterates this without a nil check, so it must be present
    hardreserves: [],
  };
  const gargul = deflateSync(Buffer.from(JSON.stringify(data), "utf8")).toString("base64");
  return { macros, gargul, reserveCount, skipped: [...skipped] };
}
