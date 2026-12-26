import { DataTypes, Model, type InferAttributes, type InferCreationAttributes, type CreationOptional } from "sequelize";
import { sequelize } from "@/lib/db";

// Mirrors the GoodBot bot's models/raidGroup.js -- same table, same columns.
// The bot's sync() creates the table. groupNumber 100 is the bench (BENCH in
// lib/groupSuggest.ts).
export class RaidGroup extends Model<InferAttributes<RaidGroup>, InferCreationAttributes<RaidGroup>> {
  declare id: CreationOptional<number>;
  declare raidID: string;
  declare signupID: number;
  declare groupNumber: number;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

RaidGroup.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    raidID: { type: DataTypes.BIGINT, allowNull: false },
    signupID: { type: DataTypes.INTEGER, allowNull: false },
    groupNumber: { type: DataTypes.TINYINT, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, modelName: "raid_group", tableName: "raid_groups" }
);
