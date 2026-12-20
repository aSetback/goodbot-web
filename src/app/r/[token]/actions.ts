"use server";

import { Op } from "sequelize";
import { Signup, RaidReserve, ReserveItem, Character } from "@/lib/models";
import { ownsSignup, raidFromReserveToken, reserveViewer } from "@/lib/reserveAccess";
import { reserveRaidKeys } from "@/lib/reserveRaidKeys";
import { hasRaidChannel, NO_CHANNEL } from "@/lib/noChannel";
import { normalizePlayerName } from "@/lib/playerName";
import { revalidatePath } from "next/cache";

// Sets a signup's reserve from the /r/[token] page. Raid managers (creator or
// guild admin) can set any signup's reserve; everyone else only their own
// signups, and only while soft reserve is enabled and the raid isn't locked --
// the same rules the bot's /reserve command applies.
export async function saveReserve(token: string, signupID: number, itemID: number) {
  const raid = await raidFromReserveToken(token);
  if (!raid) {
    throw new Error("Raid not found.");
  }

  const viewer = await reserveViewer(raid);
  if (!viewer) {
    throw new Error("Not signed in.");
  }

  const signup = await Signup.findByPk(signupID, {
    include: [{ model: Character, as: "character", include: [{ model: Character, as: "main" }] }],
  });
  if (!signup || String(signup.raidID) !== String(raid.id)) {
    throw new Error("Signup not found.");
  }

  if (!viewer.canManage) {
    if (!ownsSignup(signup, viewer.discordId)) {
      throw new Error("You can only change the reserve for your own sign-up.");
    }
    if (!raid.softreserve || raid.locked) {
      throw new Error("Reserves can't be changed for this raid right now.");
    }
  }

  if (itemID === 0) {
    await RaidReserve.destroy({ where: { signupID, raidID: signup.raidID } });
  } else {
    const item = await ReserveItem.findOne({
      where: { id: itemID, raid: { [Op.in]: await reserveRaidKeys(raid) } },
    });
    if (!item) {
      throw new Error("That item can't be reserved in this raid.");
    }
    const [reserve] = await RaidReserve.findOrBuild({
      where: { signupID, raidID: signup.raidID },
    });
    reserve.reserveItemID = itemID;
    reserve.memberID = viewer.discordId;
    await reserve.save();
  }

  revalidatePath(`/r/${token}`);
}

type PlayerResult = { error?: string };

// Adds a player to a raid made with the bot's /raidlink, which has no Discord
// sign-up to do it. Managers can add anyone; everyone else adds themselves,
// once. Errors are returned, not thrown, because production builds hide
// thrown messages from the browser.
export async function addPlayer(token: string, rawName: string): Promise<PlayerResult> {
  const raid = await raidFromReserveToken(token);
  if (!raid || hasRaidChannel(raid)) {
    return { error: "Players can't be added to this raid here." };
  }
  const viewer = await reserveViewer(raid);
  if (!viewer) {
    return { error: "Not signed in." };
  }
  if (!viewer.canManage && (!raid.softreserve || raid.locked)) {
    return { error: "Reserves can't be changed for this raid right now." };
  }

  const name = normalizePlayerName(rawName);
  if (!name) {
    return { error: "Please enter a character name, using only letters." };
  }

  const signups = await Signup.findAll({
    where: { raidID: raid.id },
    include: [{ model: Character, as: "character", include: [{ model: Character, as: "main" }] }],
  });
  if (signups.some((signup) => signup.player.toLowerCase() === name.toLowerCase())) {
    return { error: `${name} is already on the list.` };
  }
  if (!viewer.canManage && signups.some((signup) => ownsSignup(signup, viewer.discordId))) {
    return { error: "You're already on the list." };
  }

  const character = await Character.findOne({ where: { name, guildID: raid.guildID } });
  // A manager adding someone else mustn't become that sign-up's owner; "0" is
  // nobody, for names with no character on this server.
  const memberID = viewer.canManage ? (character?.memberID ?? "0") : viewer.discordId;
  await Signup.create({
    player: name,
    signup: "yes",
    role: null,
    confirmed: null,
    characterID: character ? String(character.id) : null,
    raidID: String(raid.id),
    channelID: NO_CHANNEL,
    guildID: raid.guildID,
    memberID,
  });

  revalidatePath(`/r/${token}`);
  return {};
}

// Takes a player and their reserve off a /raidlink raid.
export async function removePlayer(token: string, signupID: number): Promise<PlayerResult> {
  const raid = await raidFromReserveToken(token);
  if (!raid || hasRaidChannel(raid)) {
    return { error: "Players can't be removed from this raid here." };
  }
  const viewer = await reserveViewer(raid);
  if (!viewer) {
    return { error: "Not signed in." };
  }
  const signup = await Signup.findByPk(signupID, {
    include: [{ model: Character, as: "character", include: [{ model: Character, as: "main" }] }],
  });
  if (!signup || String(signup.raidID) !== String(raid.id)) {
    return { error: "Sign-up not found." };
  }
  if (!viewer.canManage && (!ownsSignup(signup, viewer.discordId) || !raid.softreserve || raid.locked)) {
    return { error: "You can't remove this player." };
  }

  await RaidReserve.destroy({ where: { signupID: signup.id, raidID: signup.raidID } });
  await signup.destroy();
  revalidatePath(`/r/${token}`);
  return {};
}
