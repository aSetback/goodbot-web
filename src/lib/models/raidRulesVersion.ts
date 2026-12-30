import { DataTypes, Model, type InferAttributes, type InferCreationAttributes, type CreationOptional } from "sequelize";
import { sequelize } from "@/lib/db";

// Mirrors the GoodBot bot's models/raidRulesVersion.js -- same table, same
// columns. One row for every saved state of a rule set, newest = current.
// Kept after the rule set is deleted, so it can be restored.
export class RaidRulesVersion extends Model<
  InferAttributes<RaidRulesVersion>,
  InferCreationAttributes<RaidRulesVersion>
> {
  declare id: CreationOptional<number>;
  declare raidRulesID: number;
  declare guildID: string;
  declare name: string;
  declare rules: string;
  declare action: CreationOptional<"saved" | "deleted">;
  // Empty for rules from before the history was kept.
  declare memberID: CreationOptional<string | null>;
  declare memberName: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

RaidRulesVersion.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    raidRulesID: { type: DataTypes.INTEGER, allowNull: false },
    guildID: { type: DataTypes.BIGINT, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    rules: { type: DataTypes.TEXT, allowNull: false },
    action: { type: DataTypes.STRING(16), allowNull: false, defaultValue: "saved" },
    memberID: { type: DataTypes.BIGINT, allowNull: true },
    memberName: { type: DataTypes.STRING, allowNull: true },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, modelName: "raid_rules_version", tableName: "raid_rules_versions" }
);
