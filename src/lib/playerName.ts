// Capitalizes a typed character name the way the bot does (general.ucfirst), or
// null if it isn't one. WoW Forever names can be "First Last".
export function normalizePlayerName(text: string): string | null {
  const words = String(text).trim().split(/\s+/);
  const name = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
  return /^\p{L}[\p{L}\p{M}' -]*$/u.test(name) && name.length >= 2 && name.length <= 40 ? name : null;
}
