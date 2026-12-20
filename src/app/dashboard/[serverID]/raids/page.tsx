import Link from "next/link";
import { notFound } from "next/navigation";
import { Op } from "sequelize";
import { auth } from "@/auth";
import { getUserGuilds, isGuildAdmin, getGuildMember, getGuildChannels } from "@/lib/discord";
import { Raid, Settings } from "@/lib/models";
import { hasRaidChannel } from "@/lib/noChannel";
import { encodeReserveToken } from "@/lib/reserveToken";
import { raidTypeName, raidOptionsForExpansion } from "@/lib/raidsCatalog";
import { GuildIcon } from "@/components/GuildIcon";
import { AddRaidModal } from "./AddRaidModal";

export default async function DashboardRaidsPage({
  params,
}: {
  params: Promise<{ serverID: string }>;
}) {
  const { serverID } = await params;
  const session = await auth();
  if (!session?.accessToken) {
    notFound();
  }

  const guilds = await getUserGuilds(session.accessToken);
  const server = guilds.find((guild) => guild.id === serverID && isGuildAdmin(guild));
  if (!server) {
    notFound();
  }

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const [allRaids, settings, channels] = await Promise.all([
    Raid.findAll({
      where: {
        guildID: serverID,
        date: { [Op.gte]: today },
        [Op.or]: [{ archived: null }, { archived: false }],
      },
      order: [["date", "ASC"]],
    }),
    Settings.findOne({ where: { guildID: serverID } }),
    getGuildChannels(serverID),
  ]);
  const channelNames = new Map(channels.map((channel) => [channel.id, channel.name]));

  // A raid's channel can get deleted directly in Discord without the DB
  // record being cleaned up (archiving is the only path that updates it) --
  // there's nothing useful to manage at that point, so leave it out. Raids
  // made with /raidlink never had a channel, so those stay.
  const raids = allRaids.filter((raid) => !hasRaidChannel(raid) || channelNames.has(raid.channelID));

  const leaderIDs = [...new Set(raids.map((raid) => raid.memberID))];
  const leaderEntries = await Promise.all(
    leaderIDs.map(async (memberID) => {
      const member = await getGuildMember(serverID, memberID);
      return [memberID, member.nick || member.user?.username || memberID] as const;
    })
  );
  const leaderNames = new Map(leaderEntries);

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <div className="mb-4 flex justify-center">
        <GuildIcon guild={server} />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-black dark:text-zinc-50">
            Raids &mdash; {server.name}
          </h1>
          <Link
            href={`/dashboard/${serverID}`}
            className="text-sm text-amber-600 hover:text-amber-700"
          >
            &larr; Back
          </Link>
        </div>
        <AddRaidModal serverID={serverID} raidOptions={raidOptionsForExpansion(settings?.expansion)} />
      </div>

      <table className="mt-6 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800">
            <th className="py-2 font-medium">Date</th>
            <th className="py-2 font-medium">Raid Type</th>
            <th className="py-2 font-medium">Raid Leader</th>
            <th className="py-2 font-medium">Channel</th>
            <th className="py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {raids.map((raid) => (
            <tr key={raid.id} className="border-b border-zinc-100 dark:border-zinc-900">
              <td className="py-2">{raid.date}</td>
              <td className="py-2">{raidTypeName(raid.raid)}</td>
              <td className="py-2">{leaderNames.get(raid.memberID) ?? raid.memberID}</td>
              <td className="py-2">
                <a
                  href={
                    hasRaidChannel(raid)
                      ? `https://discord.com/channels/${serverID}/${raid.channelID}`
                      : `/r/${encodeReserveToken(raid.id, raid.memberID)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-600 hover:text-amber-700"
                >
                  {hasRaidChannel(raid) ? `#${channelNames.get(raid.channelID)}` : "Reserve link"}
                </a>
              </td>
              <td className="py-2 text-right whitespace-nowrap">
                <Link
                  href={`/raids/${raid.id}/roster`}
                  className="text-amber-600 hover:text-amber-700"
                >
                  Roster
                </Link>
                <span className="mx-2 text-zinc-300 dark:text-zinc-700">|</span>
                <Link
                  href={`/raids/${raid.id}/reserves`}
                  className="text-amber-600 hover:text-amber-700"
                >
                  Reserves
                </Link>
                <span className="mx-2 text-zinc-300 dark:text-zinc-700">|</span>
                <Link
                  href={`/raids/${raid.id}/settings`}
                  className="text-amber-600 hover:text-amber-700"
                >
                  Settings
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
