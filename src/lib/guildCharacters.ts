import { Character } from "@/lib/models";

// Every character name known in a server, for name suggestions.
export async function guildCharacterNames(serverID: string): Promise<string[]> {
  const characters = await Character.findAll({ where: { guildID: serverID }, attributes: ["name"] });
  return [...new Set(characters.map((c) => c.name))].sort((a, b) => a.localeCompare(b));
}
