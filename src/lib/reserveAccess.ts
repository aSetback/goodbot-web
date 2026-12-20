import { auth } from "@/auth";
import { getUserGuilds } from "@/lib/discord";
import { hasRaidAccess } from "@/lib/requireRaidAccess";
import { decodeReserveToken } from "@/lib/reserveToken";
import { Raid } from "@/lib/models";

// The raid a /r/[token] link points at, or null for a bad or mismatched token.
export async function raidFromReserveToken(token: string): Promise<Raid | null> {
  const decoded = decodeReserveToken(token);
  if (!decoded) {
    return null;
  }
  const raid = await Raid.findByPk(decoded.raidID);
  if (!raid || String(raid.memberID) !== decoded.memberID) {
    return null;
  }
  return raid;
}

type RaidLike = { guildID: string; memberID: string };
type SignupLike = {
  memberID: string | null;
  character?: { memberID: string | null; main?: { memberID: string | null } | null } | null;
};

// Who is looking at a raid's /r/[token] reserve page, and whether they manage
// the raid (its creator or a full admin of its guild -- the same rule as the
// raid dashboard) and so may edit every signup's reserve.
export async function reserveViewer(raid: RaidLike): Promise<{ discordId: string; canManage: boolean } | null> {
  const session = await auth();
  if (!session?.discordId) {
    return null;
  }
  const discordId = session.discordId;
  if (discordId === String(raid.memberID)) {
    return { discordId, canManage: true };
  }
  if (!session.accessToken) {
    return { discordId, canManage: false };
  }
  const guilds = await getUserGuilds(session.accessToken);
  return { discordId, canManage: hasRaidAccess(guilds, raid, discordId) };
}

// A signup is yours if you made it, or if its character (or that character's
// main) is linked to your Discord account.
export function ownsSignup(signup: SignupLike, discordId: string): boolean {
  const owners = [signup.memberID, signup.character?.memberID, signup.character?.main?.memberID];
  return owners.some((owner) => owner != null && String(owner) === discordId);
}
