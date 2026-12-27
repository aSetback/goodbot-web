import Link from "next/link";
import { notFound } from "next/navigation";
import { Signup, Character, RaidGroup, RaidGroupRule, RaidReserve, Settings } from "@/lib/models";
import { getAccessibleRaid } from "@/lib/requireRaidAccess";
import { getClassRoleEmojis } from "@/lib/botInternalApi";
import { formatRaidDate } from "@/lib/formatRaidDate";
import { hasRaidChannel } from "@/lib/noChannel";
import { BARROW_DEEPS, groupSizeFor, needsBarrowDeepsKey } from "@/lib/raidKeys";
import { signupRole } from "@/lib/signupRole";
import { Breadcrumbs } from "../../Breadcrumbs";
import { RaidTabs } from "../../RaidTabs";
import { GroupBoard, type BoardPlayer } from "./GroupBoard";

export default async function RaidGroupsPage({ params }: { params: Promise<{ id: string }> }) {
  const raid = await getAccessibleRaid((await params).id);
  if (!raid) {
    notFound();
  }

  const [signups, saved, rules, reserves, emojis, settings] = await Promise.all([
    Signup.findAll({
      where: { raidID: raid.id, signup: "yes" },
      include: [{ model: Character, as: "character" }],
      order: [["id", "ASC"]],
    }),
    RaidGroup.findAll({ where: { raidID: raid.id } }),
    RaidGroupRule.findAll({ where: { guildID: raid.guildID }, order: [["id", "ASC"]] }),
    RaidReserve.findAll({ where: { raidID: raid.id }, attributes: ["signupID", "reserveItemID"] }),
    getClassRoleEmojis(),
    Settings.findOne({ where: { guildID: String(raid.guildID) } }),
  ]);

  const savedGroups = new Map(saved.map((row) => [Number(row.signupID), Number(row.groupNumber)]));
  const reserveItems = new Map<number, number[]>();
  for (const r of reserves) {
    const signupID = Number(r.signupID);
    reserveItems.set(signupID, [...(reserveItems.get(signupID) ?? []), Number(r.reserveItemID)]);
  }

  const players: BoardPlayer[] = signups.map((signup) => ({
    signupID: Number(signup.id),
    name: signup.character?.name ?? signup.player,
    class: signup.character?.class ?? null,
    role: signupRole(signup),
    confirmed: Boolean(signup.confirmed),
    reserveItems: (raid.softreserve && reserveItems.get(Number(signup.id))) || [],
    group: savedGroups.get(Number(signup.id)) ?? 0,
  }));

  const groupings = rules.flatMap((rule) =>
    rule.kind === "together" || rule.kind === "apart"
      ? [{ kind: rule.kind, playerA: rule.playerA, playerB: rule.playerB }]
      : []
  );
  const officers = rules.filter((rule) => rule.kind === "officer").map((rule) => rule.playerA);
  const keyRaid = needsBarrowDeepsKey(raid.raid);
  const keyHolders = keyRaid
    ? rules.filter((rule) => rule.kind === "key" && rule.playerB === BARROW_DEEPS).map((rule) => rule.playerA)
    : [];
  // Which class dispels what changed in Wrath and again in Cataclysm, so the
  // dispel checks would be wrong there.
  const needDispels = !["wotlk", "cata"].includes((settings?.expansion ?? "").toLowerCase());
  const setupLink = "text-amber-600 hover:underline";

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

      <p className="text-sm text-zinc-500">
        Guild setup:{" "}
        <Link href={`/guild/${raid.guildID}/officers`} className={setupLink}>
          Officers ({officers.length})
        </Link>
        {" · "}
        <Link href={`/guild/${raid.guildID}/keys`} className={setupLink}>
          Keys{keyRaid && ` (${keyHolders.length})`}
        </Link>
        {" · "}
        <Link href={`/guild/${raid.guildID}/groupings`} className={setupLink}>
          Preferred groupings ({groupings.length})
        </Link>
      </p>

      {players.length === 0 ? (
        <p className="text-sm text-zinc-500">No one has signed up yet.</p>
      ) : (
        <GroupBoard
          raidID={raid.id}
          players={players}
          rules={groupings}
          officers={officers}
          keyHolders={keyHolders}
          needDispels={needDispels}
          defaultGroupSize={groupSizeFor(raid.raid)}
          emojis={emojis}
          canPost={hasRaidChannel(raid)}
          softreserve={Boolean(raid.softreserve)}
        />
      )}
    </div>
  );
}
