// Wowhead item links for a guild's WoW version (the bot's "expansion" setting).
// Wowhead's tooltip widget (wow.zamimg.com/widgets/power.js) turns these into
// hover cards for the right game version.
const WOWHEAD_PATHS: Record<string, string> = {
  classic: "classic",
  forever: "forever",
  tbc: "tbc",
  wotlk: "wotlk",
  cata: "cata",
  mop: "mop-classic",
};

export function wowheadItemUrl(itemID: string | number | null | undefined, expansion: string | null | undefined): string | null {
  if (itemID == null || String(itemID).trim() === "") {
    return null;
  }
  const path = WOWHEAD_PATHS[expansion?.toLowerCase().trim() ?? ""] ?? "classic";
  return `https://www.wowhead.com/${path}/item=${itemID}`;
}
