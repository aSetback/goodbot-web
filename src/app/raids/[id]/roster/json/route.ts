import { Signup, Character, RaidReserve, ReserveItem } from "@/lib/models";
import { getAccessibleRaid } from "@/lib/requireRaidAccess";
import { signupRole } from "@/lib/signupRole";
import { raidSummary } from "../../raidSummary";

// /raids/[id]/roster/json -- the roster page's data, in sign-up order.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const raid = await getAccessibleRaid((await params).id);
  if (!raid) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const signups = await Signup.findAll({
    where: { raidID: raid.id, signup: "yes" },
    include: [
      { model: Character, as: "character", include: [{ model: Character, as: "main" }] },
      { model: RaidReserve, as: "reserve", include: [{ model: ReserveItem, as: "item" }] },
    ],
    order: [["id", "ASC"]],
  });

  return Response.json({
    raid: raidSummary(raid),
    signups: signups.map((signup, index) => ({
      order: index + 1,
      signupID: signup.id,
      player: signup.player,
      class: signup.character?.class ?? null,
      role: signupRole(signup),
      main: signup.character?.main?.name ?? null,
      confirmed: Boolean(signup.confirmed),
      reserve: signup.reserve?.item
        ? { name: signup.reserve.item.name, itemID: signup.reserve.item.itemID }
        : null,
    })),
  });
}
