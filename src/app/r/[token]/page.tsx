import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Op } from "sequelize";
import { auth } from "@/auth";
import { Signup, RaidReserve, ReserveItem, Character, Settings } from "@/lib/models";
import { signupRole } from "@/lib/signupRole";
import { reserveRaidKeys } from "@/lib/reserveRaidKeys";
import { ownsSignup, raidFromReserveToken, reserveViewer } from "@/lib/reserveAccess";
import { raidTypeName } from "@/lib/raidsCatalog";
import { reserveLinkMetadata } from "@/lib/reserveLinkMetadata";
import { wowheadItemUrl } from "@/lib/wowhead";
import { formatReserveTime } from "@/lib/formatReserveTime";
import { hasRaidChannel } from "@/lib/noChannel";
import { itemClasses, playerClass } from "@/lib/itemClasses";
import { classRoleEmojiUrl, getClassRoleEmojis } from "@/lib/botInternalApi";
import { WowheadTooltips } from "@/components/WowheadTooltips";
import { AddPlayerForm } from "./AddPlayerForm";
import { ReserveTable, type ReserveRow } from "./ReserveTable";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const raid = await raidFromReserveToken((await params).token);
  return raid ? reserveLinkMetadata(raid) : {};
}

export default async function ReservesPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const session = await auth();
  if (!session) {
    // proxy.ts sends people to sign in first; only link-preview crawlers get
    // here, and all they need is the metadata above.
    return <p className="px-6 py-12 text-sm">Sign in with Discord to see this raid&apos;s reserves.</p>;
  }

  const { token } = await params;
  const raid = await raidFromReserveToken(token);
  if (!raid) {
    notFound();
  }

  const viewer = await reserveViewer(raid);
  if (!viewer) {
    notFound();
  }
  // Managers can edit every row; everyone else only their own signups, and
  // only while soft reserve is on and the raid isn't locked (same as /reserve).
  const reservesOpen = Boolean(raid.softreserve) && !raid.locked;
  // Made with the bot's /raidlink: this page is the whole raid.
  const linkOnly = !hasRaidChannel(raid);

  const signups = await Signup.findAll({
    where: { raidID: raid.id, signup: "yes" },
    include: [
      { model: RaidReserve, as: "reserve", include: [{ model: ReserveItem, as: "item" }] },
      { model: Character, as: "character", include: [{ model: Character, as: "main" }] },
    ],
    order: [["player", "ASC"]],
  });

  const raidParts = await reserveRaidKeys(raid);
  const items = await ReserveItem.findAll({
    where: { raid: { [Op.in]: raidParts } },
    order: [["name", "ASC"]],
  });
  const [settings, emojis] = await Promise.all([
    Settings.findOne({ where: { guildID: String(raid.guildID) } }),
    getClassRoleEmojis(),
  ]);
  // Class and role icons in front of each name, as on the admin roster page.
  const iconsFor = (klass: string, role: string) =>
    [klass, role].flatMap((label) => {
      const src = classRoleEmojiUrl(emojis[label]);
      return src ? [{ src, label }] : [];
    });
  const itemOptions = items.map((item) => ({
    id: item.id,
    name: item.name,
    url: wowheadItemUrl(item.itemID, settings?.expansion),
    classes: itemClasses(item.itemID, settings?.expansion),
  }));

  const rows: ReserveRow[] = signups.map((signup) => {
    const mine = ownsSignup(signup, viewer.discordId);
    const item = signup.reserve?.item;
    const editable = viewer.canManage || (mine && reservesOpen);
    return {
      signupID: signup.id,
      player: signup.player,
      icons: iconsFor(signup.character?.class ?? "unknown", signupRole(signup) ?? "unknown"),
      playerClass: playerClass(signup.character?.class),
      mine,
      editable,
      removable: editable && linkOnly,
      item: item ? { id: item.id, name: item.name, url: wowheadItemUrl(item.itemID, settings?.expansion) } : null,
      changed:
        item && signup.reserve
          ? { at: signup.reserve.updatedAt.getTime(), label: formatReserveTime(signup.reserve.updatedAt) }
          : null,
    };
  });

  // With no sign-up post in Discord, players add themselves here: one
  // character each, while managers can add anyone.
  const canAdd = linkOnly && (viewer.canManage || (reservesOpen && !rows.some((row) => row.mine)));
  const myCharacters = canAdd
    ? await Character.findAll({
        where: { guildID: raid.guildID, memberID: viewer.discordId },
        order: [["mainID", "ASC"], ["id", "DESC"]],
      })
    : [];

  const raidDate = new Date(raid.date + "T00:00:00").toLocaleDateString("en-US", {
    month: "long",
    day: "2-digit",
    year: "numeric",
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
      <WowheadTooltips />
      <div>
        <h1 className="text-2xl font-semibold text-black dark:text-zinc-50">Raid Reserves</h1>
        <dl className="mt-4 grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt className="text-zinc-500">Raid Type:</dt>
          <dd>{raid.raid.split("+").map((part) => raidTypeName(part.trim())).join(" + ")}</dd>
          <dt className="text-zinc-500">Raid Date:</dt>
          <dd>{raidDate}</dd>
          {raid.time && (
            <>
              <dt className="text-zinc-500">Raid Time:</dt>
              <dd>{raid.time}</dd>
            </>
          )}
          {(raid.reserveLimit ?? 1) > 1 && (
            <>
              <dt className="text-zinc-500">Raid Limit:</dt>
              <dd>{raid.reserveLimit}</dd>
            </>
          )}
        </dl>
        {!viewer.canManage && (
          <p className="mt-4 text-sm text-zinc-500">
            {reservesOpen
              ? canAdd
                ? "Add your character below, then pick your reserve."
                : "You can change the reserve for your own sign-ups, shown at the top."
              : raid.locked
                ? "This raid is locked, so reserves can't be changed."
                : "Soft reserve isn't enabled for this raid."}
          </p>
        )}
      </div>

      {canAdd && (
        <AddPlayerForm
          token={token}
          characters={myCharacters.map((character) => character.name)}
          defaultName={rows.some((row) => row.mine) ? "" : (myCharacters[0]?.name ?? "")}
        />
      )}

      <ReserveTable token={token} rows={rows} items={itemOptions} reserveLimit={raid.reserveLimit ?? 1} />
    </div>
  );
}
