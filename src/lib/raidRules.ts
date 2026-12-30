import type { Transaction } from "sequelize";
import { sequelize } from "@/lib/db";
import { Raid, RaidRules, RaidRulesVersion } from "@/lib/models";

// Changes to a guild's rule sets, each with its history row. The bot's
// functions/raidRules.js does the same for /addrules.

export type RulesEditor = { id: string; name: string | null };

// Rules from before the history was kept get their text as the first version.
async function keepFirstVersion(guildID: string, current: RaidRules, transaction: Transaction) {
  if (await RaidRulesVersion.count({ where: { raidRulesID: current.id }, transaction })) return;
  await RaidRulesVersion.create(
    {
      raidRulesID: current.id,
      guildID,
      name: current.name,
      rules: current.rules,
      createdAt: current.updatedAt,
    },
    { transaction }
  );
}

async function checkNameFree(guildID: string, name: string, ownID: number | null, transaction: Transaction) {
  const taken = await RaidRules.findAll({ where: { guildID, name }, transaction });
  if (taken.some((row) => row.id !== ownID)) throw new Error(`There are already rules named "${name}".`);
}

async function findRules(guildID: string, id: number, transaction: Transaction): Promise<RaidRules> {
  const current = await RaidRules.findOne({ where: { id, guildID }, transaction, lock: true });
  if (!current) throw new Error("These rules no longer exist. Reload the page.");
  return current;
}

// Creates a rule set (id null) or changes one.
export async function saveRules(guildID: string, id: number | null, name: string, rules: string, editor: RulesEditor) {
  await sequelize.transaction(async (transaction) => {
    const current = id === null ? null : await findRules(guildID, id, transaction);
    if (current?.name === name && current.rules === rules) return;
    if (current?.name !== name) await checkNameFree(guildID, name, id, transaction);

    let raidRulesID: number;
    if (current) {
      await keepFirstVersion(guildID, current, transaction);
      if (current.name !== name) {
        // Raids refer to their rules by name.
        await Raid.update({ rules: name }, { where: { guildID, rules: current.name }, transaction, silent: true });
      }
      await current.update({ name, rules }, { transaction });
      raidRulesID = current.id;
    } else {
      raidRulesID = (await RaidRules.create({ guildID, name, rules }, { transaction })).id;
    }
    await RaidRulesVersion.create(
      { raidRulesID, guildID, name, rules, memberID: editor.id, memberName: editor.name },
      { transaction }
    );
  });
}

export async function deleteRules(guildID: string, id: number, editor: RulesEditor) {
  await sequelize.transaction(async (transaction) => {
    const current = await findRules(guildID, id, transaction);
    await keepFirstVersion(guildID, current, transaction);
    await RaidRulesVersion.create(
      {
        raidRulesID: current.id,
        guildID,
        name: current.name,
        rules: current.rules,
        action: "deleted",
        memberID: editor.id,
        memberName: editor.name,
      },
      { transaction }
    );
    await current.destroy({ transaction });
  });
}

// Makes an old version the current one, as a new version. The rules keep the
// name they have now; deleted rules come back under the version's name.
export async function restoreVersion(guildID: string, versionID: number, editor: RulesEditor) {
  await sequelize.transaction(async (transaction) => {
    const version = await RaidRulesVersion.findOne({ where: { id: versionID, guildID }, transaction });
    if (!version) throw new Error("That version no longer exists. Reload the page.");
    const { raidRulesID, rules } = version;
    const current = await RaidRules.findOne({ where: { id: raidRulesID, guildID }, transaction, lock: true });
    if (current?.rules === rules) return;
    if (current) {
      await current.update({ rules }, { transaction });
    } else {
      await checkNameFree(guildID, version.name, null, transaction);
      await RaidRules.create({ id: raidRulesID, guildID, name: version.name, rules }, { transaction });
    }
    await RaidRulesVersion.create(
      {
        raidRulesID,
        guildID,
        name: current?.name ?? version.name,
        rules,
        memberID: editor.id,
        memberName: editor.name,
      },
      { transaction }
    );
  });
}
