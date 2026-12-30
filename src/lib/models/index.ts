import { Raid } from "@/lib/models/raid";
import { Signup } from "@/lib/models/signup";
import { RaidReserve } from "@/lib/models/raidReserve";
import { ReserveItem } from "@/lib/models/reserveItem";
import { Character } from "@/lib/models/character";
import { Settings } from "@/lib/models/settings";
import { RaidCategory } from "@/lib/models/raidCategory";
import { RaidHash } from "@/lib/models/raidHash";
import { Log } from "@/lib/models/log";
import { Guild } from "@/lib/models/guild";
import { RaidGroup } from "@/lib/models/raidGroup";
import { RaidGroupRule } from "@/lib/models/raidGroupRule";
import { RaidRules } from "@/lib/models/raidRules";
import { RaidRulesVersion } from "@/lib/models/raidRulesVersion";

Signup.hasOne(RaidReserve, { as: "reserve", sourceKey: "id", foreignKey: "signupID" });
RaidReserve.belongsTo(Signup, { foreignKey: "signupID" });

RaidReserve.belongsTo(ReserveItem, { as: "item", targetKey: "id", foreignKey: "reserveItemID" });

Signup.belongsTo(Character, { as: "character", targetKey: "id", foreignKey: "characterID" });
Character.belongsTo(Character, { as: "main", targetKey: "id", foreignKey: "mainID" });

export { Raid, Signup, RaidReserve, ReserveItem, Character, Settings, RaidCategory, RaidHash, Log, Guild, RaidGroup, RaidGroupRule, RaidRules, RaidRulesVersion };
