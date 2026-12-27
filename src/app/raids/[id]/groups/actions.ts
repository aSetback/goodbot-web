"use server";

import { deflateSync } from "zlib";
import { Op } from "sequelize";
import { revalidatePath } from "next/cache";
import { sequelize } from "@/lib/db";
import { Raid, Signup, Character, RaidGroup, RaidReserve, ReserveItem } from "@/lib/models";
import { postRaidGroups } from "@/lib/botInternalApi";
import { hasRaidChannel } from "@/lib/noChannel";
import { requireRaidAccess } from "@/lib/requireRaidAccess";
import { attempt, type ActionResult } from "@/lib/actionResult";
import { BENCH, inviteMacros } from "@/lib/groupSuggest";

async function loadRaid(raidID: number): Promise<Raid> {
  const raid = await Raid.findByPk(raidID);
  if (!raid) {
    throw new Error("Raid not found.");
  }
  await requireRaidAccess(raid);
  return raid;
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

// Saves only the players given (group 0 = unassigned), so two people editing
// the same raid don't undo each other's moves.
export async function saveGroupChanges(raidID: number, changes: GroupAssignment[]): Promise<ActionResult> {
  return attempt(async () => {
    const raid = await loadRaid(raidID);
    const valid = await raidSignupIDs(raid.id, changes.map((c) => Number(c.signupID)));
    const accepted = changes
      .map((c) => ({ signupID: Number(c.signupID), group: c.group }))
      .filter(
        (c) =>
          valid.has(c.signupID) &&
          Number.isInteger(c.group) &&
          ((c.group >= 0 && c.group <= 20) || c.group === BENCH)
      );
    const rows = accepted
      .filter((c) => c.group > 0)
      .map((c) => ({ raidID: String(raid.id), signupID: c.signupID, groupNumber: c.group }));

    await sequelize.transaction(async (transaction) => {
      await RaidGroup.destroy({
        where: { raidID: raid.id, signupID: { [Op.in]: accepted.map((c) => c.signupID) } },
        transaction,
      });
      if (rows.length) await RaidGroup.bulkCreate(rows, { transaction });
    });
    revalidatePath(`/raids/${raidID}/groups`);
  });
}

// Posts the saved groups to the raid's Discord channel.
export async function postSavedGroups(raidID: number): Promise<ActionResult> {
  return attempt(async () => {
    const raid = await loadRaid(raidID);
    if (!hasRaidChannel(raid)) {
      throw new Error("This raid has no Discord channel to post to.");
    }
    await postRaidGroups(raid.id);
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
  const raid = await loadRaid(raidID);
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
