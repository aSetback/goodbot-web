// When rules were saved, in Eastern time: "Dec 20, 2026, 2:40 PM EST". With
// the year, since rule sets go back years.
export function formatRulesTime(date: Date): string {
  return date
    .toLocaleString("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    })
    .replace(/\u202f/g, " ");
}
