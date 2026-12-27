import { DataTypes, Model, type InferAttributes, type InferCreationAttributes, type CreationOptional } from "sequelize";
import { sequelize } from "@/lib/db";

export type GroupRuleKind = "together" | "apart" | "officer" | "key";

// Mirrors the GoodBot bot's models/raidGroupRule.js -- same table, same
// columns. Per-guild; players are matched by character name, case ignored.
// An "officer" row is one entry of the guild's Officers list: the name is in
// playerA and playerB is "". A "key" row is a character with a raid key: the
// name is in playerA and the raid the key opens ("BD") is in playerB.
export class RaidGroupRule extends Model<InferAttributes<RaidGroupRule>, InferCreationAttributes<RaidGroupRule>> {
  declare id: CreationOptional<number>;
  declare guildID: string;
  declare kind: GroupRuleKind;
  declare playerA: string;
  declare playerB: string;
  declare memberID: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

RaidGroupRule.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    guildID: { type: DataTypes.BIGINT, allowNull: false },
    kind: { type: DataTypes.STRING(16), allowNull: false },
    playerA: { type: DataTypes.STRING, allowNull: false },
    playerB: { type: DataTypes.STRING, allowNull: false },
    memberID: { type: DataTypes.BIGINT, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, modelName: "raid_group_rule", tableName: "raid_group_rules" }
);
