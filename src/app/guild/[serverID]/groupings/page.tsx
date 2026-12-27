import { notFound } from "next/navigation";
import { RaidGroupRule } from "@/lib/models";
import { guildCharacterNames } from "@/lib/guildCharacters";
import { getGuildSetupAccess } from "@/lib/requireGuildSetupAccess";
import { GuildSetupShell } from "../GuildSetupShell";
import { GroupingList } from "./GroupingList";

export default async function GroupingsPage({ params }: { params: Promise<{ serverID: string }> }) {
  const access = await getGuildSetupAccess((await params).serverID);
  if (!access) {
    notFound();
  }
  const { guild, isAdmin } = access;
  const [rows, characterNames] = await Promise.all([
    RaidGroupRule.findAll({ where: { guildID: guild.id, kind: ["together", "apart"] }, order: [["id", "ASC"]] }),
    guildCharacterNames(guild.id),
  ]);
  const groupings = rows.flatMap((row) =>
    row.kind === "together" || row.kind === "apart"
      ? [{ id: Number(row.id), kind: row.kind, playerA: row.playerA, playerB: row.playerB }]
      : []
  );

  return (
    <GuildSetupShell guild={guild} isAdmin={isAdmin} active="groupings">
      <p className="max-w-2xl text-sm text-zinc-500">
        Players who should share a group, or be kept apart. &ldquo;Suggest groups&rdquo; follows these, and the Groups
        tab warns when a group breaks one. Players are matched by character name.
      </p>
      <GroupingList serverID={guild.id} groupings={groupings} characterNames={characterNames} />
    </GuildSetupShell>
  );
}
