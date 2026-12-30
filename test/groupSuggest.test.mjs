import { test } from "node:test";
import assert from "node:assert/strict";
import { BENCH, DISPELS, checkDispels, checkKeys, dispelGaps, dispelsOf, lastResortDispelsOf, positionOf, sharedReserves, suggestGroups } from "../src/lib/groupSuggest.ts";

const ROLES = ["tank", "healer", "healer", "dps", "dps", "caster", "caster", "dps"];
const CLASSES = ["warrior", "priest", "druid", "rogue", "hunter", "mage", "warlock", "shaman"];
const raid = (n) =>
  Array.from({ length: n }, (_, i) => ({ signupID: i + 1, name: `P${i + 1}`, class: CLASSES[i % 8], role: ROLES[i % 8] }));

// How many of the groups have at least one of the names.
function covered(players, assignment, names) {
  return new Set(
    players.filter((p) => names.includes(p.name)).map((p) => assignment.get(p.signupID)).filter((g) => g !== BENCH)
  ).size;
}
const sizes = (assignment) => {
  const counts = {};
  for (const g of assignment.values()) counts[g] = (counts[g] ?? 0) + 1;
  return counts;
};

test("each group gets a key and an officer", () => {
  const players = raid(60);
  // P1 is both; a naive split would waste that by doubling up
  const { assignment, warnings } = suggestGroups(players, 3, [], ["P1", "P9", "P17"], 20, ["P1", "P2", "P3"]);
  assert.equal(covered(players, assignment, ["P1", "P9", "P17"]), 3);
  assert.equal(covered(players, assignment, ["P1", "P2", "P3"]), 3);
  assert.deepEqual(warnings, []);
  assert.deepEqual(sizes(assignment), { 1: 20, 2: 20, 3: 20 });
});

test("every key goes to a different group when there are too few", () => {
  const players = raid(60);
  const { assignment, warnings } = suggestGroups(players, 3, [], [], 20, ["P4", "P12"]);
  assert.equal(covered(players, assignment, ["P4", "P12"]), 2);
  assert.deepEqual(warnings, ["Group 3 has no key."]);
});

test("a late key holder is not benched, but spare ones can be", () => {
  const players = raid(45);
  const one = suggestGroups(players, 2, [], [], 20, ["P45"]).assignment;
  assert.notEqual(one.get(45), BENCH);
  const spare = suggestGroups(players, 2, [], [], 20, ["P4", "P5", "P44"]).assignment;
  assert.equal(spare.get(44), BENCH);
});

test("keys respect 'apart' rules, moving another key if needed", () => {
  const players = raid(40);
  const rules = [
    { kind: "apart", playerA: "P1", playerB: "P4" },
    { kind: "together", playerA: "P2", playerB: "P10" },
  ];
  const { assignment, warnings } = suggestGroups(players, 2, rules, ["P1", "P9"], 20, ["P4", "P5"]);
  assert.notEqual(assignment.get(1), assignment.get(4));
  assert.equal(assignment.get(2), assignment.get(10));
  assert.equal(covered(players, assignment, ["P4", "P5"]), 2);
  assert.deepEqual(warnings, []);
});

test("without keys nothing changes and nothing warns", () => {
  const players = raid(60);
  assert.deepEqual(suggestGroups(players, 3, [], ["P1"], 20, []), suggestGroups(players, 3, [], ["P1"], 20));
  assert.deepEqual(checkKeys(players, new Map([[1, 1]]), []), []);
});

test("random raids: keys and officers cover as many groups as they can", () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 300; i++) {
    const players = raid(20 + random(60));
    const count = 1 + random(4);
    const pick = (n) => [...new Set(Array.from({ length: n }, () => `P${1 + random(players.length)}`))];
    const officers = pick(random(6));
    const keys = pick(random(6));
    const { assignment } = suggestGroups(players, count, [], officers, 100, keys);
    assert.equal(assignment.size, players.length);
    assert.equal(covered(players, assignment, officers), Math.min(count, officers.length), "officers");
    assert.equal(covered(players, assignment, keys), Math.min(count, keys.length), "keys");
    const groupSizes = Object.values(sizes(assignment));
    assert.ok(Math.max(...groupSizes) - Math.min(...groupSizes) <= count, "even sizes");
  }
});

const make = (...list) =>
  list.map(([klass, role], i) => ({ signupID: i + 1, name: `P${i + 1}`, class: klass, role }));

test("classes dispel what they can; bear tanks and felhunters are a last resort", () => {
  const can = (klass, role = "healer") => dispelsOf({ class: klass, role });
  assert.deepEqual(can("Mage", "caster"), ["curse"]);
  assert.deepEqual(can("paladin", "tank"), ["magic", "poison", "disease"]);
  assert.deepEqual(can("druid"), ["curse", "poison"]);
  assert.deepEqual(can("druid", "tank"), []);
  assert.deepEqual(can("warlock", "caster"), []);
  assert.deepEqual(lastResortDispelsOf({ class: "druid", role: "tank" }), ["curse", "poison"]);
  assert.deepEqual(lastResortDispelsOf({ class: "druid", role: "healer" }), []);
  assert.deepEqual(lastResortDispelsOf({ class: "warlock", role: "caster" }), ["magic"]);
  assert.deepEqual(
    checkDispels(make(["druid", "tank"], ["warlock", "caster"]), new Map([[1, 1], [2, 1]])),
    [
      "Group 1 can't dispel disease (needs a priest, paladin or shaman).",
      "Group 1 only has a felhunter to dispel magic.",
      "Group 1 only has a druid tank to dispel curse.",
      "Group 1 only has a druid tank to dispel poison.",
    ]
  );
  assert.deepEqual(can(null, null), []);
});

// The four real Barrow Deeps groups of 2026-12-26: group 3 had no decurser.
const BARROW = [
  ["druid healer", "hunter dps", "mage caster", "paladin tank", "priest caster", "rogue dps", "shaman healer", "shaman dps", "warrior dps"],
  ["druid caster", "mage caster", "paladin tank", "paladin dps", "priest healer", "rogue dps", "shaman dps", "shaman healer", "warlock caster", "warrior tank"],
  ["hunter dps", "paladin healer", "paladin dps", "priest healer", "priest caster", "rogue dps", "shaman dps", "shaman healer", "warrior dps", "warrior tank"],
  ["druid tank", "hunter dps", "mage caster", "paladin healer", "priest healer", "rogue dps", "shaman healer", "shaman dps", "warlock caster", "warrior tank"],
];

test("the group without a decurser is warned about, and suggested groups fix it", () => {
  const players = make(...BARROW.flat().map((p) => p.split(" ")));
  const actual = new Map();
  let id = 0;
  BARROW.forEach((group, g) => group.forEach(() => actual.set(++id, g + 1)));
  assert.deepEqual(checkDispels(players, actual), ["Group 3 can't dispel curse (needs a mage or druid)."]);
  const { assignment, warnings } = suggestGroups(players, 4, [], [], 10);
  assert.deepEqual(warnings, []);
  assert.deepEqual(Object.values(sizes(assignment)).sort(), [10, 10, 10, 9].sort());
});

test("a druid tank goes where there is no other decurser", () => {
  const rest = [...Array(4).fill(["paladin", "healer"]), ...Array(10).fill(["rogue", "dps"])];
  const { assignment, warnings } = suggestGroups(make(["druid", "tank"], ["mage", "caster"], ...rest), 2, [], [], 8);
  assert.notEqual(assignment.get(1), assignment.get(2));
  assert.deepEqual(warnings, [`Group ${assignment.get(1)} only has a druid tank to dispel curse.`]);
  // With two mages it isn't relied on, wherever it is.
  assert.deepEqual(
    suggestGroups(make(["druid", "tank"], ["mage", "caster"], ["mage", "caster"], ...rest.slice(1)), 2, [], [], 8).warnings, []);
});

test("a benched decurser comes in when a group would have none", () => {
  const players = make(
    ...Array(4).fill(["paladin", "healer"]), ...Array(5).fill(["rogue", "dps"]),
    ["mage", "caster"], ...Array(11).fill(["warrior", "dps"]), ["mage", "caster"]
  );
  const { assignment, warnings } = suggestGroups(players, 2, [], [], 10);
  assert.notEqual(assignment.get(22), BENCH);
  assert.equal(sizes(assignment)[BENCH], 2);
  assert.deepEqual(warnings, []);
});

test("random raids: every dispel, officer and key covers as many groups as it can", () => {
  const classes = ["warrior", "rogue", "hunter", "warlock", "mage", "druid", "priest", "paladin", "shaman"];
  const roles = { warrior: ["tank", "dps"], druid: ["tank", "healer", "caster", "dps"], priest: ["healer", "caster"], paladin: ["tank", "healer", "dps"], shaman: ["healer", "dps", "caster"], mage: ["caster"], warlock: ["caster"], rogue: ["dps"], hunter: ["dps"] };
  let seed = 11;
  const random = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  let short = 0;
  const RUNS = 300;
  for (let i = 0; i < RUNS; i++) {
    const count = 2 + random(4);
    const players = make(
      ...Array.from({ length: count * 10 }, () => {
        const klass = classes[(random(90) / 10) | 0];
        return [klass, roles[klass][(random(roles[klass].length * 10) / 10) | 0]];
      })
    );
    const pick = (n) => [...new Set(Array.from({ length: n }, () => `P${1 + random(players.length)}`))];
    const officers = pick(count);
    const keys = pick(count);
    const { assignment } = suggestGroups(players, count, [], officers, 10, keys);
    assert.deepEqual(Object.values(sizes(assignment)), Array(count).fill(10));
    assert.equal(covered(players, assignment, officers), Math.min(count, officers.length), "officers");
    assert.equal(covered(players, assignment, keys), Math.min(count, keys.length), "keys");
    const groups = Array.from({ length: count }, (_, g) => players.filter((p) => assignment.get(p.signupID) === g + 1));
    const gaps = groups.map(dispelGaps);
    const missing = gaps.flatMap((g) => g.missing).length;
    const uncovered = missing + gaps.flatMap((g) => g.lastResort).length;
    const lacking = (...sources) => DISPELS.reduce(
      (sum, d) => sum + Math.max(0, count - players.filter((p) => sources.some((of) => of(p).includes(d))).length), 0);
    if (missing > lacking(dispelsOf, lastResortDispelsOf) || uncovered > lacking(dispelsOf)) short++;
  }
  assert.equal(short, 0, `${short} of ${RUNS} raids left a fixable gap`);
});

const byGroup = (players, assignment, count) =>
  Array.from({ length: count }, (_, g) => players.filter((p) => assignment.get(p.signupID) === g + 1));

test("players who reserved the same item are separated", () => {
  const players = raid(40).map((p) => ({ ...p, reserveItems: [] }));
  for (const [item, ids] of [[7, [4, 12, 20, 28]], [8, [5, 6]], [9, [2, 3, 7]]]) {
    for (const id of ids) players[id - 1].reserveItems.push(item);
  }
  const { assignment, warnings } = suggestGroups(players, 4, [], ["P1", "P9", "P17", "P25"], 10, ["P4", "P5", "P6", "P7"]);
  assert.equal(byGroup(players, assignment, 4).reduce((n, g) => n + sharedReserves(g), 0), 0);
  assert.deepEqual(warnings, []);
});

test("a pairing wins over a shared reserve", () => {
  const players = raid(20).map((p) => ({ ...p, reserveItems: p.signupID === 4 || p.signupID === 12 ? [7] : [] }));
  const { assignment } = suggestGroups(players, 2, [{ kind: "together", playerA: "P4", playerB: "P12" }], [], 10);
  assert.equal(assignment.get(4), assignment.get(12));
});

test("random raids: separating reserves costs nothing else", () => {
  let seed = 5;
  const random = (n) => Math.floor(((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const roleSpread = (groups) =>
    groups.map((g) => ["tank", "healer", "melee", "ranged"].reduce((s, pos) => s + g.filter((p) => positionOf(p.role, p.class) === pos).length ** 2, 0)).reduce((a, b) => a + b);
  let before = 0;
  let after = 0;
  let least = 0;
  let slowest = 0;
  for (let i = 0; i < 60; i++) {
    const [count, size] = [[4, 10], [3, 20], [2, 40]][i % 3];
    const plain = raid(count * size);
    const players = plain.map((p) => ({ ...p, reserveItems: [random(40), 100 + random(40)] }));
    const pick = () => Array.from({ length: count }, () => `P${1 + random(players.length)}`);
    const [officers, keys] = [pick(), pick()];
    const rules = [{ kind: "together", playerA: "P2", playerB: "P11" }, { kind: "apart", playerA: "P3", playerB: "P5" }];
    const base = suggestGroups(plain, count, rules, officers, size, keys);
    const start = performance.now();
    const result = suggestGroups(players, count, rules, officers, size, keys);
    slowest = Math.max(slowest, performance.now() - start);
    const [was, now] = [base, result].map((r) => byGroup(players, r.assignment, count));
    assert.deepEqual(now.map((g) => g.length).sort(), was.map((g) => g.length).sort());
    assert.ok(roleSpread(now) <= roleSpread(was), "roles stay as even");
    assert.equal(result.warnings.length, base.warnings.length, "no new warnings");
    before += was.reduce((n, g) => n + sharedReserves(g), 0);
    after += now.reduce((n, g) => n + sharedReserves(g), 0);
    // Spreading each item's takers evenly is the best any split could do.
    const takers = {};
    for (const p of players) for (const item of p.reserveItems) takers[item] = (takers[item] ?? 0) + 1;
    for (const n of Object.values(takers)) {
      const [each, extra] = [Math.floor(n / count), n % count];
      least += extra * ((each + 1) * each) / 2 + (count - extra) * (each * (each - 1)) / 2;
    }
  }
  console.log(`shared reserves: ${before} before, ${after} after, ${least} at the very best; slowest ${Math.round(slowest)} ms`);
  assert.ok(after <= least * 1.1, "close to the best possible");
  assert.ok(slowest < 2000, "fast enough");
});

test("mages and warlocks saved as dps are ranged", () => {
  for (const klass of ["mage", "warlock", "Hunter"]) assert.equal(positionOf("dps", klass), "ranged");
  for (const klass of ["rogue", "warrior", "paladin", null]) assert.equal(positionOf("dps", klass), "melee");
  assert.equal(positionOf("caster", "paladin"), "ranged");
  assert.equal(positionOf("healer", "mage"), "healer");
});

test("unconfirmed players are benched before any confirmed one", () => {
  // 31 of 60 confirmed, all of them late sign-ups.
  const players = raid(60).map((p) => ({ ...p, confirmed: p.signupID > 29 }));
  // An officer, a key holder and a paired player who aren't confirmed don't take a confirmed place.
  const rules = [{ kind: "together", playerA: "P2", playerB: "P3" }];
  for (const [count, size] of [[2, 10], [3, 10], [2, 20], [4, 10]]) {
    const { assignment } = suggestGroups(players, count, rules, ["P1"], size, ["P4"]);
    const placed = players.filter((p) => assignment.get(p.signupID) !== BENCH);
    assert.equal(placed.length, count * size);
    assert.equal(placed.filter((p) => p.confirmed).length, Math.min(31, count * size));
  }
});

test("dispel trades don't bench a confirmed player for one who isn't", () => {
  const rogues = Array.from({ length: 10 }, (_, i) => ({
    signupID: i + 1, name: `R${i + 1}`, class: "rogue", role: "dps", confirmed: true,
  }));
  const mage = (confirmed) => ({ signupID: 11, name: "M", class: "mage", role: "caster", confirmed });
  assert.equal(suggestGroups([...rogues, mage(false)], 1, [], [], 10).assignment.get(11), BENCH);
  assert.notEqual(suggestGroups([...rogues, mage(true)], 1, [], [], 10).assignment.get(11), BENCH);
});

test("when everyone or no one is confirmed the result is the same", () => {
  const all = (confirmed) => raid(45).map((p) => ({ ...p, confirmed }));
  const run = (players) => suggestGroups(players, 2, [], ["P1", "P9"], 20, ["P4", "P44"]);
  assert.deepEqual(run(all(true)), run(raid(45)));
  assert.deepEqual(run(all(false)), run(raid(45)));
});
