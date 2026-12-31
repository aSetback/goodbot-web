// The current day for raid lists, as "2026-12-30". The server's clock is UTC,
// where the day ends at 7 PM Eastern (4 PM Pacific), so evening raids would
// drop off the list just before they start. Pacific time keeps a raid listed
// until the day is over everywhere in the mainland US.
export function raidToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}
