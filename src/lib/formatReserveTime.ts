// When a reserve was entered or last changed, in Eastern time whatever the
// server's or visitor's clock says: "Dec 20, 2:40 PM EST" (EDT in summer).
export function formatReserveTime(date: Date): string {
  return date
    .toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    })
    .replace(/\u202f/g, " ");
}
