import { notFound } from "next/navigation";
import { RaidRules, RaidRulesVersion } from "@/lib/models";
import { formatRulesTime } from "@/lib/formatRulesTime";
import { getGuildSetupAccess } from "@/lib/requireGuildSetupAccess";
import { GuildSetupShell } from "../GuildSetupShell";
import { RulesList, type RuleSet, type RuleSetVersion } from "./RulesList";

export default async function RaidRulesPage({ params }: { params: Promise<{ serverID: string }> }) {
  const access = await getGuildSetupAccess((await params).serverID);
  if (!access) {
    notFound();
  }
  const { guild, isAdmin } = access;
  const [rows, versionRows] = await Promise.all([
    RaidRules.findAll({ where: { guildID: guild.id }, order: [["name", "ASC"], ["id", "ASC"]] }),
    RaidRulesVersion.findAll({ where: { guildID: guild.id }, order: [["id", "DESC"]] }),
  ]);

  // Newest first.
  const history = new Map<number, RuleSetVersion[]>();
  for (const v of versionRows) {
    const list = history.get(Number(v.raidRulesID)) ?? [];
    list.push({
      id: Number(v.id),
      name: v.name,
      rules: v.rules,
      deleted: v.action === "deleted",
      time: formatRulesTime(v.createdAt),
      by: v.memberName,
    });
    history.set(Number(v.raidRulesID), list);
  }

  const current: RuleSet[] = rows.map((row) => {
    const versions = history.get(Number(row.id)) ?? [];
    return {
      id: Number(row.id),
      name: row.name,
      rules: row.rules,
      time: formatRulesTime(row.updatedAt),
      by: versions[0]?.by ?? null,
      versions,
    };
  });
  const currentIDs = new Set(current.map((r) => r.id));
  const deleted: RuleSet[] = [...history]
    .filter(([id]) => !currentIDs.has(id))
    .map(([id, versions]) => ({ ...versions[0], id, versions }));

  return (
    <GuildSetupShell guild={guild} isAdmin={isAdmin} active="rules">
      <p className="max-w-2xl text-sm text-zinc-500">
        The server&rsquo;s rule sets, the same ones <code>/addrules</code> makes. To use one, type{" "}
        <code>/setrules</code> and its name in the raid&rsquo;s channel: <code>/dupe</code> then posts it in the new
        raid. <code>/showrules</code> posts one right away.
      </p>
      <RulesList serverID={guild.id} current={current} deleted={deleted} />
    </GuildSetupShell>
  );
}
