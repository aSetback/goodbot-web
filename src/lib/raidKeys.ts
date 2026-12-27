import { foreverRaidKey } from "@/lib/reserveRaidKeys";

// The one raid that needs a key so far. Saved as playerB of a "key" rule.
export const BARROW_DEEPS = "BD";

// Whether a raid's type (e.g. "BD", "Barrow Deeps" or "HS+BD") includes the
// Barrow Deeps.
export function needsBarrowDeepsKey(raidType: string): boolean {
  return raidType.split("+").some((part) => foreverRaidKey(part) === `WF-${BARROW_DEEPS}`);
}

// Players per group the Groups tab starts with. Other raids start at 20.
const GROUP_SIZES: Record<string, number> = { "WF-BD": 10, "WF-HS": 20, "WF-ONY": 40 };
const DEFAULT_GROUP_SIZE = 20;

// A combined raid (e.g. "HS+BD") takes the bigger size.
export function groupSizeFor(raidType: string): number {
  const sizes = raidType.split("+").flatMap((part) => GROUP_SIZES[foreverRaidKey(part)] ?? []);
  return sizes.length ? Math.max(...sizes) : DEFAULT_GROUP_SIZE;
}
