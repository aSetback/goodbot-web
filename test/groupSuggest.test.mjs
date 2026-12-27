import { test } from "node:test";
import assert from "node:assert/strict";
import { BENCH, checkKeys, suggestGroups } from "../src/lib/groupSuggest.ts";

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
