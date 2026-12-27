import { notFound } from "next/navigation";
import { RaidGroupRule } from "@/lib/models";
import { guildCharacterNames } from "@/lib/guildCharacters";
import { getGuildSetupAccess } from "@/lib/requireGuildSetupAccess";
import { GuildSetupShell } from "../GuildSetupShell";
import { NameList } from "../NameList";

export default async function OfficersPage({ params }: { params: Promise<{ serverID: string }> }) {
  const access = await getGuildSetupAccess((await params).serverID);
  if (!access) {
    notFound();
  }
  const { guild, isAdmin } = access;
  const [rows, characterNames] = await Promise.all([
    RaidGroupRule.findAll({ where: { guildID: guild.id, kind: "officer" } }),
    guildCharacterNames(guild.id),
  ]);
  const entries = rows
    .map((row) => ({ id: Number(row.id), name: row.playerA }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <GuildSetupShell guild={guild} isAdmin={isAdmin} active="officers">
      <p className="max-w-2xl text-sm text-zinc-500">
        &ldquo;Suggest groups&rdquo; puts at least one officer in each group, and the Groups tab warns when a group has
        none. Officers are matched by character name, so add alts too.
      </p>
      <NameList
        serverID={guild.id}
        kind="officer"
        entries={entries}
        characterNames={characterNames}
        addLabel="Add officer"
        emptyText="No officers yet."
      />
    </GuildSetupShell>
  );
}
