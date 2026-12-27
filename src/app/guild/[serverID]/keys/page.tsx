import { notFound } from "next/navigation";
import { RaidGroupRule } from "@/lib/models";
import { guildCharacterNames } from "@/lib/guildCharacters";
import { BARROW_DEEPS } from "@/lib/raidKeys";
import { getGuildSetupAccess } from "@/lib/requireGuildSetupAccess";
import { GuildSetupShell } from "../GuildSetupShell";
import { NameList } from "../NameList";

export default async function KeysPage({ params }: { params: Promise<{ serverID: string }> }) {
  const access = await getGuildSetupAccess((await params).serverID);
  if (!access) {
    notFound();
  }
  const { guild, isAdmin } = access;
  const [rows, characterNames] = await Promise.all([
    RaidGroupRule.findAll({ where: { guildID: guild.id, kind: "key", playerB: BARROW_DEEPS } }),
    guildCharacterNames(guild.id),
  ]);
  const entries = rows
    .map((row) => ({ id: Number(row.id), name: row.playerA }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <GuildSetupShell guild={guild} isAdmin={isAdmin} active="keys">
      <p className="max-w-2xl text-sm text-zinc-500">
        Characters with a Barrow Deeps key. In Barrow Deeps raids, &ldquo;Suggest groups&rdquo; puts at least one key in
        each group when enough key holders sign up, and the Groups tab warns when a group has none. Add the character
        that holds the key.
      </p>
      <NameList
        serverID={guild.id}
        kind="key"
        entries={entries}
        characterNames={characterNames}
        addLabel="Add key"
        emptyText="No keys yet."
      />
    </GuildSetupShell>
  );
}
