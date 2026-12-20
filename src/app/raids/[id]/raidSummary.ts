import type { Raid } from "@/lib/models";

// The raid header shared by the /json views of a raid's pages.
export function raidSummary(raid: Raid) {
  return {
    id: raid.id,
    name: raid.name || raid.raid,
    raid: raid.raid,
    date: raid.date,
    guildID: raid.guildID,
    channelID: raid.channelID,
    softreserve: Boolean(raid.softreserve),
    confirmation: Boolean(raid.confirmation),
  };
}
