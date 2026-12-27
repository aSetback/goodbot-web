import { notFound } from "next/navigation";
import { Signup, Character, RaidReserve, ReserveItem, Settings } from "@/lib/models";
import { getAccessibleRaid } from "@/lib/requireRaidAccess";
import { getClassRoleEmojis } from "@/lib/botInternalApi";
import { formatRaidDate } from "@/lib/formatRaidDate";
import { signupRole } from "@/lib/signupRole";
import { EmojiIcon } from "@/components/EmojiIcon";
import { WowheadTooltips } from "@/components/WowheadTooltips";
import { wowheadItemUrl } from "@/lib/wowhead";
import { Breadcrumbs } from "../../Breadcrumbs";
import { RaidTabs } from "../../RaidTabs";
import { getCopyConfirmSources } from "../../actions";
import { ConfirmButtons } from "./ConfirmButtons";
import { RefreshChannelButton } from "./RefreshChannelButton";
import { RosterBulkActions } from "./RosterBulkActions";

const ROLES: { role: string; label: string }[] = [
  { role: "tank", label: "Tanks" },
  { role: "healer", label: "Healers" },
  { role: "caster", label: "Casters" },
  { role: "dps", label: "DPS" },
];

export default async function RaidRosterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const raid = await getAccessibleRaid((await params).id);
  if (!raid) {
    notFound();
  }

  const [signups, emojis, copySources, settings] = await Promise.all([
    Signup.findAll({
      where: { raidID: raid.id, signup: "yes" },
      include: [
        { model: Character, as: "character", include: [{ model: Character, as: "main" }] },
        { model: RaidReserve, as: "reserve", include: [{ model: ReserveItem, as: "item" }] },
      ],
      order: [["id", "ASC"]],
    }),
    getClassRoleEmojis(),
    raid.confirmation ? getCopyConfirmSources(raid.id) : null,
    Settings.findOne({ where: { guildID: String(raid.guildID) } }),
  ]);

  const rows = signups.map((signup, index) => ({
    signup,
    order: index + 1,
    class: signup.character?.class ?? "unknown",
    role: signupRole(signup) ?? "unknown",
    mainName: signup.character?.main?.name ?? null,
    reserveItem: signup.reserve?.item ?? null,
  }));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      {/* Wowhead's tooltip widget turns the item links below into hover cards;
          wowheadItemUrl picks the Wowhead version from the server's WoW version. */}
      <WowheadTooltips />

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

      <RaidTabs raidID={raid.id} active="roster" />

      {raid.confirmation && copySources && (
        <RosterBulkActions
          raidID={raid.id}
          channelOptions={copySources.options}
          defaultChannelID={copySources.defaultChannelID}
        />
      )}

      {ROLES.map(({ role, label }) => {
        const roleRows = rows
          .filter((row) => row.role === role)
          .sort((a, b) => a.class.localeCompare(b.class) || a.order - b.order);
        if (roleRows.length === 0) return null;

        const nameWidth = raid.softreserve ? "w-[50%]" : "w-[75%]";

        return (
          <table key={role} className="w-full table-fixed text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="w-8 py-2 font-medium" />
                <th className={`${nameWidth} py-2 font-medium`}>{label}</th>
                {raid.softreserve && <th className="w-[25%] py-2 font-medium">Reserve</th>}
                <th className="w-[25%] py-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {roleRows.map(({ signup, class: klass, role: rowRole, mainName, reserveItem, order }) => (
                <tr key={signup.id} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 w-8 text-zinc-400">{order}</td>
                  <td className="py-2 truncate">
                    <span className="mr-2.5 inline-flex items-center gap-0.5 align-middle">
                      <EmojiIcon emoji={emojis[klass]} label={klass} />
                      <EmojiIcon emoji={emojis[rowRole]} label={rowRole} />
                    </span>
                    {signup.player}{" "}
                    {mainName && mainName !== signup.player && (
                      <span className="text-orange-500">({mainName})</span>
                    )}
                  </td>
                  {raid.softreserve && (
                    <td className="py-2 truncate">
                      {reserveItem ? (
                        reserveItem.itemID ? (
                          <a
                            href={wowheadItemUrl(reserveItem.itemID, settings?.expansion) ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="text-amber-600 hover:text-amber-700"
                          >
                            {reserveItem.name}
                          </a>
                        ) : (
                          reserveItem.name
                        )
                      ) : (
                        <span className="text-zinc-400">&mdash;</span>
                      )}
                    </td>
                  )}
                  <td className="py-2 text-right">
                    {raid.confirmation && (
                      <ConfirmButtons
                        raidID={raid.id}
                        signupID={signup.id}
                        confirmed={Boolean(signup.confirmed)}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}

      <div className="mt-4">
        <p className="text-sm text-zinc-500 italic">
          Confirmations sync to the sign-up channel automatically about 15 seconds after the last
          change, or immediately via the button below.
        </p>
        <div className="mt-3">
          <RefreshChannelButton raidID={raid.id} />
        </div>
      </div>
    </div>
  );
}
