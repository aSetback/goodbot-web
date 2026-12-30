import { DataTypes, Model, type InferAttributes, type InferCreationAttributes, type CreationOptional } from "sequelize";
import { sequelize } from "@/lib/db";

// Mirrors the GoodBot bot's models/raidRules.js -- same table, same columns.
// A guild's named rule sets. raids.rules holds the name of the one in use.
export class RaidRules extends Model<InferAttributes<RaidRules>, InferCreationAttributes<RaidRules>> {
  declare id: CreationOptional<number>;
  declare guildID: string;
  declare name: string;
  declare rules: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

RaidRules.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    guildID: { type: DataTypes.BIGINT, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    rules: { type: DataTypes.TEXT, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, modelName: "raid_rules", tableName: "raid_rules" }
);
