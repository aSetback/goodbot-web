"use server";

import { revalidatePath } from "next/cache";
import { RaidGroupRule } from "@/lib/models";
import { attempt, type ActionResult } from "@/lib/actionResult";
import { BARROW_DEEPS } from "@/lib/raidKeys";
import { requireGuildSetupAccess } from "@/lib/requireGuildSetupAccess";

export type NameListKind = "officer" | "key";

const MAX_NAME_LENGTH = 255;

// Adds one or more character names (separated by commas or new lines) to the
// guild's officers or key holders. Names already on the list are skipped.
export async function addNames(serverID: string, kind: NameListKind, input: string): Promise<ActionResult> {
  return attempt(async () => {
    const { guild, discordId } = await requireGuildSetupAccess(serverID);
    if (kind !== "officer" && kind !== "key") throw new Error("Unknown list.");
    const names = input.split(/[,\n]/).map((n) => n.trim()).filter(Boolean);
    if (!names.length) throw new Error("Enter a character name.");
    if (names.some((n) => n.length > MAX_NAME_LENGTH)) throw new Error("That name is too long.");

    const playerB = kind === "key" ? BARROW_DEEPS : "";
    const existing = await RaidGroupRule.findAll({ where: { guildID: guild.id, kind, playerB } });
    const listed = new Set(existing.map((row) => row.playerA.toLowerCase()));
    const added = names.filter((name) => {
      if (listed.has(name.toLowerCase())) return false;
      listed.add(name.toLowerCase());
      return true;
    });
    if (!added.length) {
      throw new Error(names.length === 1 ? `${names[0]} is already on the list.` : "They are all on the list already.");
    }
    await RaidGroupRule.bulkCreate(
      added.map((name) => ({ guildID: guild.id, kind, playerA: name, playerB, memberID: discordId }))
    );
    revalidatePath(`/guild/${guild.id}`, "layout");
  });
}

export async function addGrouping(serverID: string, kind: string, playerA: string, playerB: string): Promise<ActionResult> {
  return attempt(async () => {
    const { guild, discordId } = await requireGuildSetupAccess(serverID);
    const a = playerA.trim();
    const b = playerB.trim();
    if (kind !== "together" && kind !== "apart") throw new Error("Unknown grouping type.");
    if (!a || !b) throw new Error("Enter both players.");
    if (a.length > MAX_NAME_LENGTH || b.length > MAX_NAME_LENGTH) throw new Error("That name is too long.");
    if (a.toLowerCase() === b.toLowerCase()) throw new Error("Pick two different players.");
    await RaidGroupRule.create({ guildID: guild.id, kind, playerA: a, playerB: b, memberID: discordId });
    revalidatePath(`/guild/${guild.id}`, "layout");
  });
}

export async function removeEntry(serverID: string, id: number): Promise<ActionResult> {
  return attempt(async () => {
    const { guild } = await requireGuildSetupAccess(serverID);
    await RaidGroupRule.destroy({ where: { id: Number(id), guildID: guild.id } });
    revalidatePath(`/guild/${guild.id}`, "layout");
  });
}
