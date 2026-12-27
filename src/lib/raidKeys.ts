import { foreverRaidKey } from "@/lib/reserveRaidKeys";

// The one raid that needs a key so far. Saved as playerB of a "key" rule.
export const BARROW_DEEPS = "BD";

// Whether a raid's type (e.g. "BD", "Barrow Deeps" or "HS+BD") includes the
// Barrow Deeps.
export function needsBarrowDeepsKey(raidType: string): boolean {
  return raidType.split("+").some((part) => foreverRaidKey(part) === `WF-${BARROW_DEEPS}`);
}
