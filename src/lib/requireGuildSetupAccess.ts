import { auth } from "@/auth";
import { getUserGuilds, isGuildAdmin, type DiscordGuild } from "@/lib/discord";
import { Raid } from "@/lib/models";

export type GuildSetupAccess = { guild: DiscordGuild; discordId: string; isAdmin: boolean };

// The guild-wide lists (officers, keys, preferred groupings) can be edited by
// server admins and by members who have made a raid there: raid leaders
// already manage their raids' groups without being an admin.
// Returns null when the server is unknown or off limits.
export async function getGuildSetupAccess(serverID: string): Promise<GuildSetupAccess | null> {
  const session = await auth();
  if (!session?.accessToken || !session.discordId) {
    return null;
  }
  const guilds = await getUserGuilds(session.accessToken);
  const guild = guilds.find((g) => g.id === serverID);
  if (!guild) {
    return null;
  }
  const isAdmin = isGuildAdmin(guild);
  if (!isAdmin && !(await Raid.count({ where: { guildID: guild.id, memberID: session.discordId } }))) {
    return null;
  }
  return { guild, discordId: session.discordId, isAdmin };
}

export async function requireGuildSetupAccess(serverID: string): Promise<GuildSetupAccess> {
  const access = await getGuildSetupAccess(serverID);
  if (!access) {
    throw new Error("Not authorized for this server.");
  }
  return access;
}
