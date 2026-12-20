import { Signup, RaidReserve, ReserveItem } from "@/lib/models";
import { getAccessibleRaid } from "@/lib/requireRaidAccess";
import { raidSummary } from "../../raidSummary";

// /raids/[id]/reserves/json -- the reserves page's data, by player name.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const raid = await getAccessibleRaid((await params).id);
  if (!raid) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const signups = await Signup.findAll({
    where: { raidID: raid.id, signup: "yes" },
    include: [{ model: RaidReserve, as: "reserve", include: [{ model: ReserveItem, as: "item" }] }],
    order: [["player", "ASC"]],
  });

  return Response.json({
    raid: raidSummary(raid),
    reserves: signups.map((signup) => ({
      signupID: signup.id,
      player: signup.player,
      reserve: signup.reserve?.item
        ? { name: signup.reserve.item.name, itemID: signup.reserve.item.itemID }
        : null,
    })),
  });
}
