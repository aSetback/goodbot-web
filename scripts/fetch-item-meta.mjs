// Builds src/data/item-meta/<version>.json from Wowhead's tooltip API: slot,
// armor/weapon type and class restriction per item ID, used by the reserve
// dropdown to show each player only the gear their class can use.
//
// Usage: node scripts/fetch-item-meta.mjs <wowhead version> <items json>...
//   e.g. node scripts/fetch-item-meta.mjs forever ../GoodBot/items/wf-*-items.json
// The items files are GoodBot's items/*-items.json ([itemID, raid, name] rows).
import fs from "node:fs";
import path from "node:path";

const [version, ...files] = process.argv.slice(2);
if (!version || files.length === 0) {
  console.error("usage: node scripts/fetch-item-meta.mjs <version> <items json>...");
  process.exit(1);
}

const outPath = path.join(import.meta.dirname, "..", "src", "data", "item-meta", `${version}.json`);
const meta = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};

const ids = [...new Set(files.flatMap((file) => JSON.parse(fs.readFileSync(file, "utf8")).map((row) => String(row[0]))))];

function parse(tooltip) {
  const html = tooltip.replace(/<!--.*?-->/g, "");
  const entry = {};
  // <table width="100%"><tr><td>Legs</td><th><span ...>Leather</span></th></tr></table>
  // (cloaks and other untyped slots have no <th>)
  const slotType = html.match(/<table width="100%"><tr><td>([^<]+)<\/td>(?:<th>(?:<span[^>]*>)?([^<]*))?/);
  if (slotType) {
    entry.slot = slotType[1].trim();
    if (slotType[2]?.trim()) entry.type = slotType[2].trim();
  } else {
    const slotOnly = html.match(/<br>(Head|Neck|Shoulder|Back|Chest|Shirt|Tabard|Wrist|Hands|Waist|Legs|Feet|Finger|Trinket|One-Hand|Two-Hand|Main Hand|Off Hand|Held In Off-hand|Ranged|Relic|Thrown)<br>/);
    if (slotOnly) entry.slot = slotOnly[1];
  }
  const classes = html.match(/Classes: (.*?)<\/div>/);
  if (classes) {
    entry.classes = [...classes[1].matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1].toLowerCase());
  }
  return entry;
}

let fetched = 0;
for (const id of ids) {
  if (meta[id]) continue;
  const res = await fetch(`https://nether.wowhead.com/${version}/tooltip/item/${id}`);
  if (!res.ok) {
    console.warn(`item ${id}: HTTP ${res.status}`);
    continue;
  }
  const data = await res.json();
  if (!data.tooltip) {
    console.warn(`item ${id}: no tooltip`);
    continue;
  }
  meta[id] = { name: data.name, ...parse(data.tooltip) };
  fetched++;
  await new Promise((resolve) => setTimeout(resolve, 150));
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const sorted = Object.fromEntries(Object.entries(meta).sort(([a], [b]) => Number(a) - Number(b)));
fs.writeFileSync(outPath, JSON.stringify(sorted, null, 1) + "\n");
console.log(`${version}: ${Object.keys(meta).length} items (${fetched} fetched) -> ${outPath}`);
