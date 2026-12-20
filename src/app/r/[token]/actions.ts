"use server";

import { Op } from "sequelize";
import { Signup, RaidReserve, ReserveItem, Character } from "@/lib/models";
import { ownsSignup, raidFromReserveToken, reserveViewer } from "@/lib/reserveAccess";
import { reserveRaidKeys } from "@/lib/reserveRaidKeys";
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
