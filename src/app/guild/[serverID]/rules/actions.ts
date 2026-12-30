"use server";

import { revalidatePath } from "next/cache";
import { attempt, type ActionResult } from "@/lib/actionResult";
import { getGuildMember } from "@/lib/discord";
import { deleteRules, restoreVersion, saveRules, type RulesEditor } from "@/lib/raidRules";
import { requireGuildSetupAccess } from "@/lib/requireGuildSetupAccess";
import { MAX_RULES_LENGTH, MAX_RULES_NAME_LENGTH } from "./limits";

// The name shown in the history. A failed lookup shouldn't block the change.
async function editorOf(guildID: string, discordId: string): Promise<RulesEditor> {
  const member = await getGuildMember(guildID, discordId).catch(() => null);
  return { id: discordId, name: member?.nick || member?.user?.username || null };
}

async function change(
  serverID: string,
  action: (guildID: string, editor: RulesEditor) => Promise<void>
): Promise<ActionResult> {
  return attempt(async () => {
    const { guild, discordId } = await requireGuildSetupAccess(serverID);
    await action(guild.id, await editorOf(guild.id, discordId));
    revalidatePath(`/guild/${guild.id}/rules`);
  });
}

export async function saveRuleSet(
  serverID: string,
  id: number | null,
  name: string,
  rules: string
): Promise<ActionResult> {
  return change(serverID, async (guildID, editor) => {
    const trimmed = name.trim();
    // Browsers send line breaks as \r\n in some cases; Discord counts \n.
    const text = rules.replace(/\r\n/g, "\n").trim();
    if (!trimmed) throw new Error("Enter a name.");
    if (!text) throw new Error("Enter the rules.");
    if (trimmed.length > MAX_RULES_NAME_LENGTH) throw new Error("That name is too long.");
    if (text.length > MAX_RULES_LENGTH) {
      throw new Error(`Rules can be at most ${MAX_RULES_LENGTH} characters, the most Discord allows in one message.`);
    }
    await saveRules(guildID, id === null ? null : Number(id), trimmed, text, editor);
  });
}

export async function deleteRuleSet(serverID: string, id: number): Promise<ActionResult> {
  return change(serverID, (guildID, editor) => deleteRules(guildID, Number(id), editor));
}

export async function restoreRuleSetVersion(serverID: string, versionID: number): Promise<ActionResult> {
  return change(serverID, (guildID, editor) => restoreVersion(guildID, Number(versionID), editor));
}
