import { notFound } from "next/navigation";
import { Signup, Character, RaidGroup, RaidGroupRule, RaidReserve } from "@/lib/models";
import { getAccessibleRaid } from "@/lib/requireRaidAccess";
import { getClassRoleEmojis } from "@/lib/botInternalApi";
import { formatRaidDate } from "@/lib/formatRaidDate";
import { hasRaidChannel } from "@/lib/noChannel";
import { Breadcrumbs } from "../../Breadcrumbs";
import { RaidTabs } from "../../RaidTabs";
import { GroupBoard, type BoardPlayer } from "./GroupBoard";
import { GroupRules } from "./GroupRules";
import { OfficerList } from "./OfficerList";

export default async function RaidGroupsPage({ params }: { params: Promise<{ id: string }> }) {
  const raid = await getAccessibleRaid((await params).id);
  if (!raid) {
    notFound();
  }

  const [signups, saved, rules, reserves, emojis] = await Promise.all([
    Signup.findAll({
      where: { raidID: raid.id, signup: "yes" },
      include: [{ model: Character, as: "character" }],
      order: [["id", "ASC"]],
    }),
    RaidGroup.findAll({ where: { raidID: raid.id } }),
    RaidGroupRule.findAll({ where: { guildID: raid.guildID }, order: [["id", "ASC"]] }),
    RaidReserve.findAll({ where: { raidID: raid.id }, attributes: ["signupID"] }),
    getClassRoleEmojis(),
  ]);

  const savedGroups = new Map(saved.map((row) => [Number(row.signupID), Number(row.groupNumber)]));
  const reserveCounts = new Map<number, number>();
  for (const r of reserves) reserveCounts.set(Number(r.signupID), (reserveCounts.get(Number(r.signupID)) ?? 0) + 1);

  const players: BoardPlayer[] = signups.map((signup) => ({
    signupID: Number(signup.id),
    name: signup.character?.name ?? signup.player,
    class: signup.character?.class ?? null,
    role: signup.role || signup.character?.role || null,
    confirmed: Boolean(signup.confirmed),
    reserves: reserveCounts.get(Number(signup.id)) ?? 0,
    group: savedGroups.get(Number(signup.id)) ?? 0,
  }));

  const ruleRows = rules.flatMap((rule) =>
    rule.kind === "officer"
      ? []
      : [{ id: Number(rule.id), kind: rule.kind, playerA: rule.playerA, playerB: rule.playerB }]
  );
  const officers = rules
    .filter((rule) => rule.kind === "officer")
    .map((rule) => ({ id: Number(rule.id), name: rule.playerA }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-12">
      <div>
        <Breadcrumbs
          items={[
            { label: "Raids", href: `/dashboard/${raid.guildID}/raids` },
            { label: raid.name },
          ]}
        />
        <h1 className="mt-1 text-2xl font-semibold text-black dark:text-zinc-50">{raid.name}</h1>
        <p className="text-sm text-zinc-500">{formatRaidDate(raid.date)}</p>
      </div>

      <RaidTabs raidID={raid.id} active="groups" />

      {players.length === 0 ? (
        <p className="text-sm text-zinc-500">No one has signed up yet.</p>
      ) : (
        <GroupBoard
          raidID={raid.id}
          players={players}
          rules={ruleRows}
          officers={officers.map((o) => o.name)}
          emojis={emojis}
          canPost={hasRaidChannel(raid)}
          softreserve={Boolean(raid.softreserve)}
        />
      )}

      <OfficerList raidID={raid.id} officers={officers} playerNames={players.map((p) => p.name)} />

      <GroupRules raidID={raid.id} rules={ruleRows} playerNames={players.map((p) => p.name)} />
    </div>
  );
}
