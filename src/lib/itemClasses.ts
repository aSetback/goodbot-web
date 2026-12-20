import foreverMeta from "@/data/item-meta/forever.json";

// Per-version item metadata from Wowhead (scripts/fetch-item-meta.mjs):
// slot, armor/weapon type and, for tokens and class books, the classes listed.
type ItemMeta = { name?: string; slot?: string; type?: string; classes?: string[] };
const ITEM_META: Record<string, Record<string, ItemMeta>> = {
  forever: foreverMeta as Record<string, ItemMeta>,
};

export const PLAYER_CLASSES = ["warrior", "paladin", "hunter", "shaman", "rogue", "druid", "mage", "priest", "warlock"];

// Each class's own armor type (what it's expected to wear, not everything it can).
const ARMOR_CLASSES: Record<string, string[]> = {
  Cloth: ["mage", "priest", "warlock"],
  Leather: ["rogue", "druid"],
  Mail: ["hunter", "shaman"],
  Plate: ["warrior", "paladin"],
};
const ARMOR_SLOTS = new Set(["Head", "Shoulder", "Chest", "Wrist", "Hands", "Waist", "Legs", "Feet"]);
const RELIC_CLASSES: Record<string, string[]> = {
  Totem: ["shaman"],
  Libram: ["paladin"],
  Idol: ["druid"],
};
const SHIELD_CLASSES = ["warrior", "paladin", "shaman"];

// The classes an item is meant for, or null if anyone can use it (or we have
// no data for it). Armor is matched to each class's own armor type; cloaks,
// jewellery, trinkets and weapons aren't restricted.
export function itemClasses(itemID: string | null | undefined, expansion: string | null | undefined): string[] | null {
  if (!itemID) return null;
  const meta = ITEM_META[expansion?.toLowerCase().trim() ?? ""]?.[String(itemID)];
  if (!meta) return null;
  if (meta.classes?.length) return meta.classes;
  if (meta.slot && ARMOR_SLOTS.has(meta.slot) && meta.type && ARMOR_CLASSES[meta.type]) return ARMOR_CLASSES[meta.type];
  if (meta.slot === "Relic" && meta.type && RELIC_CLASSES[meta.type]) return RELIC_CLASSES[meta.type];
  if (meta.type === "Shield") return SHIELD_CLASSES;
  return null;
}

// A character's class as one of PLAYER_CLASSES, or null if unknown.
export function playerClass(klass: string | null | undefined): string | null {
  const key = klass?.toLowerCase().trim() ?? "";
  return PLAYER_CLASSES.includes(key) ? key : null;
}
