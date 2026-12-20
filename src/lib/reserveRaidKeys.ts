import { Settings } from "@/lib/models";

// Mirrors the bot's functions/reserves.js itemRaidKeys(): raids that exist in more
// than one WoW version (eg. Onyxia in Classic and in WoW Forever) keep their WoW
// Forever items under a "WF-" prefix in reserve_items, chosen by the server's
// expansion setting (/wowversion in Discord).
const FOREVER_ALIASES: Record<string, string> = {
  ONYXIA: "ONY",
  HYJAL: "HS",
  MH: "HS",
  BARROW: "BD",
  BARROWDEEPS: "BD",
};

export function foreverRaidKey(part: string): string {
  const key = part.toUpperCase().replace(/[\s']/g, "");
  return "WF-" + (FOREVER_ALIASES[key] ?? key);
}

export async function reserveRaidKeys(raid: { raid: string; guildID: string | number | bigint }): Promise<string[]> {
  let parts = raid.raid
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const settings = await Settings.findOne({ where: { guildID: String(raid.guildID) } });
  if (settings?.expansion?.toLowerCase() === "forever") {
    parts = parts.map(foreverRaidKey);
  }
  return parts;
}
