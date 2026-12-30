// Splits one raid's sign-ups into N groups (e.g. 60 sign-ups -> three 20-man
// runs). Pure functions, used by the Groups tab in the browser.

export type Position = "tank" | "healer" | "melee" | "ranged";
export const POSITIONS: Position[] = ["tank", "healer", "melee", "ranged"];
export const POSITION_LETTER: Record<Position, string> = { tank: "T", healer: "H", melee: "M", ranged: "R" };

// The bench is saved as this group number. Same as BENCH in the bot's
// functions/raidGroups.js.
export const BENCH = 100;

export type GroupPlayer = {
  signupID: number;
  name: string;
  class: string | null;
  role: string | null;
  reserveItems?: number[]; // the items they soft reserved
  confirmed?: boolean;
};

export type GroupRule = { kind: "together" | "apart"; playerA: string; playerB: string };

// GoodBot stores tank/healer/dps/caster. Hunters are the ranged "dps", and some
// mages and warlocks are saved as "dps" too.
// Same mapping as the bot's functions/raidGroups.js.
const RANGED_CLASSES = ["hunter", "mage", "warlock"];

export function positionOf(role: string | null, klass: string | null): Position {
  const r = (role ?? "").toLowerCase();
  if (r === "tank" || r === "healer") return r;
  if (r === "caster") return "ranged";
  return RANGED_CLASSES.includes((klass ?? "").toLowerCase()) ? "ranged" : "melee";
}

export type Dispel = "magic" | "curse" | "poison" | "disease";
export const DISPELS: Dispel[] = ["magic", "curse", "poison", "disease"];

// What each class can remove from a raid member (Classic, TBC and WoW Forever
// spells).
const CLASS_DISPELS: Record<string, Dispel[]> = {
  druid: ["curse", "poison"],
  mage: ["curse"],
  paladin: ["magic", "poison", "disease"],
  priest: ["magic", "disease"],
  shaman: ["poison", "disease"],
};

const isBearTank = (player: Pick<GroupPlayer, "class" | "role">) =>
  (player.class ?? "").trim().toLowerCase() === "druid" && positionOf(player.role, player.class) === "tank";

// Druid tanks are left out, see lastResortDispelsOf.
export function dispelsOf(player: Pick<GroupPlayer, "class" | "role">): Dispel[] {
  return isBearTank(player) ? [] : CLASS_DISPELS[(player.class ?? "").trim().toLowerCase()] ?? [];
}

// Dispels that only count when the group has nothing better: druid tanks have
// to leave bear form, and a warlock has to have a Felhunter out.
export function lastResortDispelsOf(player: Pick<GroupPlayer, "class" | "role">): Dispel[] {
  if (isBearTank(player)) return CLASS_DISPELS.druid;
  return (player.class ?? "").trim().toLowerCase() === "warlock" ? ["magic"] : [];
}

// What a group can't dispel at all, and what it can only as a last resort.
export function dispelGaps(group: Pick<GroupPlayer, "class" | "role">[]): { missing: Dispel[]; lastResort: Dispel[] } {
  const covered = new Set(group.flatMap(dispelsOf));
  const backup = new Set(group.flatMap(lastResortDispelsOf));
  const open = DISPELS.filter((d) => !covered.has(d));
  return { missing: open.filter((d) => !backup.has(d)), lastResort: open.filter((d) => backup.has(d)) };
}

const key = (name: string) => name.trim().toLowerCase();

// Tells whether a character name is on one of the guild's lists (officers,
// key holders).
export function nameMatcher(list: string[]): (name: string) => boolean {
  const names = new Set(list.map(key));
  return (name) => names.has(key(name));
}

// Rules name characters; a rule applies to whichever sign-ups have that name.
function indexByName(players: GroupPlayer[]): Map<string, GroupPlayer[]> {
  const byName = new Map<string, GroupPlayer[]>();
  for (const p of players) {
    const list = byName.get(key(p.name)) ?? [];
    list.push(p);
    byName.set(key(p.name), list);
  }
  return byName;
}

function apartPairs(players: GroupPlayer[], rules: GroupRule[]): Map<number, Set<number>> {
  const byName = indexByName(players);
  const apart = new Map<number, Set<number>>();
  for (const rule of rules) {
    if (rule.kind !== "apart") continue;
    for (const a of byName.get(key(rule.playerA)) ?? []) {
      for (const b of byName.get(key(rule.playerB)) ?? []) {
        if (a.signupID === b.signupID) continue;
        if (!apart.has(a.signupID)) apart.set(a.signupID, new Set());
        if (!apart.has(b.signupID)) apart.set(b.signupID, new Set());
        apart.get(a.signupID)!.add(b.signupID);
        apart.get(b.signupID)!.add(a.signupID);
      }
    }
  }
  return apart;
}

// "together" rules chain: A+B and B+C put A, B and C in one cluster.
function togetherClusters(players: GroupPlayer[], rules: GroupRule[]): GroupPlayer[][] {
  const parent = new Map<number, number>(players.map((p) => [p.signupID, p.signupID]));
  const find = (id: number): number => {
    while (parent.get(id) !== id) id = parent.get(id)!;
    return id;
  };
  const byName = indexByName(players);
  for (const rule of rules) {
    if (rule.kind !== "together") continue;
    for (const a of byName.get(key(rule.playerA)) ?? []) {
      for (const b of byName.get(key(rule.playerB)) ?? []) {
        parent.set(find(a.signupID), find(b.signupID));
      }
    }
  }
  const clusters = new Map<number, GroupPlayer[]>();
  for (const p of players) {
    const root = find(p.signupID);
    clusters.set(root, [...(clusters.get(root) ?? []), p]);
  }
  return [...clusters.values()];
}

// Who sits out when there are too many sign-ups: players who aren't confirmed
// before any who are, whatever else they bring. Within each, the latest to sign up, taking
// damage dealers before tanks and healers, and officers, players with a
// "together" partner or needed key holders only when no one else is left.
// Only one key per group is needed, so further key holders get no priority.
// If that leaves fewer dispellers of some kind than groups, the earliest ones
// on the bench trade places with players who aren't needed for anything. Druid
// tanks and warlocks come in that way only if there still aren't enough. A
// confirmed player never gives up their place to one who isn't.
function pickBench(
  players: GroupPlayer[],
  extra: number,
  rules: GroupRule[],
  isOfficer: (name: string) => boolean,
  hasKey: (name: string) => boolean,
  groupCount: number,
  needDispels: boolean
): Set<number> {
  if (extra <= 0) return new Set();
  const confirmed = (p: GroupPlayer) => Number(Boolean(p.confirmed));
  const neededKeys = new Set(
    players
      .filter((p) => hasKey(p.name))
      .sort(
        (a, b) =>
          confirmed(b) - confirmed(a) ||
          Number(isOfficer(b.name)) - Number(isOfficer(a.name)) ||
          a.signupID - b.signupID
      )
      .slice(0, groupCount)
      .map((p) => p.signupID)
  );
  const paired = new Set(
    togetherClusters(players, rules)
      .filter((cluster) => cluster.length > 1)
      .flatMap((cluster) => cluster.map((p) => p.signupID))
  );
  const keep = (p: GroupPlayer) => {
    if (isOfficer(p.name) || neededKeys.has(p.signupID)) return 3;
    if (paired.has(p.signupID)) return 2;
    return ["tank", "healer"].includes(positionOf(p.role, p.class)) ? 1 : 0;
  };
  const order = players.slice().sort(
    (a, b) => confirmed(a) - confirmed(b) || keep(a) - keep(b) || b.signupID - a.signupID
  );
  const bench = order.slice(0, extra);
  const active = order.slice(extra);
  if (needDispels) {
    const allDispels = (p: GroupPlayer) => [...dispelsOf(p), ...lastResortDispelsOf(p)];
    for (const dispels of [dispelsOf, allDispels]) {
      const have = (d: Dispel) => active.filter((p) => dispels(p).includes(d)).length;
      for (const dispel of DISPELS) {
        while (have(dispel) < groupCount) {
          const incoming = bench
            .filter((p) => dispels(p).includes(dispel))
            .sort((a, b) => confirmed(b) - confirmed(a) || a.signupID - b.signupID)[0];
          // `active` is ordered from the first to bench to the last. Tanks,
          // healers, officers and the like stay.
          const outgoing =
            incoming &&
            active.find(
              (p) =>
                keep(p) === 0 &&
                confirmed(p) <= confirmed(incoming) &&
                dispels(p).every((d) => have(d) > groupCount)
            );
          if (!incoming || !outgoing) break;
          bench.splice(bench.indexOf(incoming), 1, outgoing);
          active.splice(active.indexOf(outgoing), 1);
          active.push(incoming);
        }
      }
    }
  }
  return new Set(bench.map((p) => p.signupID));
}

// Picks a different cluster for each group in `open`, for as many groups as
// possible (bipartite matching), trying clusters in the order given.
function matchClusters(
  open: number[],
  clusters: GroupPlayer[][],
  fits: (group: number, cluster: GroupPlayer[]) => boolean
): Map<number, GroupPlayer[]> {
  const groupOfCluster = new Map<number, number>();
  const assign = (group: number, tried: Set<number>): boolean => {
    for (let i = 0; i < clusters.length; i++) {
      if (tried.has(i) || !fits(group, clusters[i])) continue;
      tried.add(i);
      const current = groupOfCluster.get(i);
      if (current === undefined || assign(current, tried)) {
        groupOfCluster.set(i, group);
        return true;
      }
    }
    return false;
  };
  for (const group of open) assign(group, new Set());
  return new Map([...groupOfCluster].map(([i, group]) => [group, clusters[i]]));
}

// Swaps clusters between groups while some group can't dispel something (or
// only as a last resort) and a swap lowers the cost. Officers, keys and "apart" rules weigh more than
// dispels, which weigh more than an even spread of roles and classes.
function coverDispels(
  groups: GroupPlayer[][][],
  capacity: number,
  apart: Map<number, Set<number>>,
  needs: ((name: string) => boolean)[]
) {
  const size = (group: GroupPlayer[][]) => group.reduce((sum, cluster) => sum + cluster.length, 0);
  const missing = (group: GroupPlayer[][]) => {
    if (!group.length) return 0;
    const gaps = dispelGaps(group.flat());
    return gaps.missing.length * 1000 + gaps.lastResort.length * 200;
  };
  const cost = (group: GroupPlayer[][]) => {
    const members = group.flat();
    let total = missing(group);
    for (const has of needs) if (!members.some((p) => has(p.name))) total += 10000;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const [a, b] = [members[i], members[j]];
        if (apart.get(a.signupID)?.has(b.signupID)) total += 100000;
        if (positionOf(a.role, a.class) === positionOf(b.role, b.class)) total += 10;
        if ((a.class ?? "") === (b.class ?? "")) total += 4;
      }
    }
    return total;
  };

  for (let round = 0; round < 50 && groups.some((group) => missing(group) > 0); round++) {
    const costs = groups.map(cost);
    let best: { gain: number; g: number; h: number; newG: GroupPlayer[][]; newH: GroupPlayer[][] } | null = null;
    for (let g = 0; g < groups.length; g++) {
      for (let h = g + 1; h < groups.length; h++) {
        // Only swaps that involve a group in need can help.
        if (!missing(groups[g]) && !missing(groups[h])) continue;
        const limitG = Math.max(capacity, size(groups[g]));
        const limitH = Math.max(capacity, size(groups[h]));
        for (const a of groups[g]) {
          for (const b of groups[h]) {
            const newG = [...groups[g].filter((c) => c !== a), b];
            const newH = [...groups[h].filter((c) => c !== b), a];
            if (a.length !== b.length && (size(newG) > limitG || size(newH) > limitH)) continue;
            const gain = costs[g] + costs[h] - cost(newG) - cost(newH);
            if (gain > (best?.gain ?? 0)) best = { gain, g, h, newG, newH };
          }
        }
      }
    }
    if (!best) return;
    groups[best.g] = best.newG;
    groups[best.h] = best.newH;
  }
}

// How many pairs of players in the group reserved the same item.
export function sharedReserves(group: GroupPlayer[]): number {
  const takers = new Map<number, number>();
  let pairs = 0;
  for (const p of group) {
    for (const item of new Set(p.reserveItems ?? [])) {
      const others = takers.get(item) ?? 0;
      pairs += others;
      takers.set(item, others + 1);
    }
  }
  return pairs;
}

// Last pass: swaps clusters of the same size between groups so that fewer
// players in a group reserved the same item. A swap may not break an "apart"
// rule, cost a group its officer, key or a dispel, or make the roles less
// even; classes may end up a little less even.
function separateReserves(
  groups: GroupPlayer[][][],
  apart: Map<number, Set<number>>,
  needs: ((name: string) => boolean)[],
  needDispels: boolean
) {
  const players = groups.flat(2);
  if (!sharedReserves(players)) return;
  const indexOf = new Map(players.map((p, i) => [p.signupID, i]));
  const items = players.map((p) => new Set(p.reserveItems ?? []));
  const positions = players.map((p) => positionOf(p.role, p.class));
  type Links = { shared: number; role: number; klass: number };
  // What each pair of players would add to a group they are both in.
  const links: Links[][] = players.map((a, i) =>
    players.map((b, j) => ({
      shared: i === j ? 0 : [...items[i]].filter((item) => items[j].has(item)).length,
      role: i !== j && positions[i] === positions[j] ? 1 : 0,
      klass: i !== j && (a.class ?? "") === (b.class ?? "") ? 1 : 0,
    }))
  );
  const sum = (i: number, others: number[]): Links => {
    const total = { shared: 0, role: 0, klass: 0 };
    for (const j of others) {
      total.shared += links[i][j].shared;
      total.role += links[i][j].role;
      total.klass += links[i][j].klass;
    }
    return total;
  };
  const ids = (cluster: GroupPlayer[]) => cluster.map((p) => indexOf.get(p.signupID)!);
  const breaksRule = (cluster: GroupPlayer[], group: GroupPlayer[][]) =>
    cluster.some((p) => {
      const avoid = apart.get(p.signupID);
      return avoid && group.some((other) => other.some((member) => avoid.has(member.signupID)));
    });
  const gaps = (group: GroupPlayer[]) => {
    const { missing, lastResort } = dispelGaps(group);
    return missing.length * 10 + lastResort.length;
  };
  const keepsCoverage = (before: GroupPlayer[][], after: GroupPlayer[][]) =>
    before.every((group, i) =>
      needs.every((has) => !group.some((p) => has(p.name)) || after[i].some((p) => has(p.name)))
    ) &&
    (!needDispels || before.every((group, i) => gaps(after[i]) <= gaps(group)));

  for (let round = 0; round < 200; round++) {
    // Each player's links to each group as it is now.
    const members = groups.map((group) => group.flatMap(ids));
    const toGroup = players.map((_, i) => members.map((group) => sum(i, group)));
    let best: { score: number; g: number; h: number; newG: GroupPlayer[][]; newH: GroupPlayer[][] } | null = null;
    for (let g = 0; g < groups.length; g++) {
      for (let h = g + 1; h < groups.length; h++) {
        for (const a of groups[g]) {
          for (const b of groups[h]) {
            if (a.length !== b.length) continue;
            const [ia, ib] = [ids(a), ids(b)];
            const change = { shared: 0, role: 0, klass: 0 };
            const add = (own: number[], other: number[], from: number, to: number) => {
              for (const i of own) {
                const [gained, lost] = [toGroup[i][to], toGroup[i][from]];
                const [swapped, inside] = [sum(i, other), sum(i, own)];
                for (const k of ["shared", "role", "klass"] as const) {
                  change[k] += gained[k] - swapped[k] - (lost[k] - inside[k]);
                }
              }
            };
            add(ia, ib, g, h);
            add(ib, ia, h, g);
            if (change.shared >= 0 || change.role > 0) continue;
            const score = change.shared * 1000 + change.role * 10 + change.klass * 4;
            if (score >= (best?.score ?? 0)) continue;
            const newG = [...groups[g].filter((c) => c !== a), b];
            const newH = [...groups[h].filter((c) => c !== b), a];
            if (breaksRule(b, newG) || breaksRule(a, newH)) continue;
            if (!keepsCoverage([groups[g].flat(), groups[h].flat()], [newG.flat(), newH.flat()])) continue;
            best = { score, g, h, newG, newH };
          }
        }
      }
    }
    if (!best) return;
    groups[best.g] = best.newG;
    groups[best.h] = best.newH;
  }
}

export type Suggestion = { assignment: Map<number, number>; warnings: string[] };

// Greedy: place the hardest pieces first (players bound by a rule, then tanks,
// then healers, then bigger clusters), each into the group where it costs least. Cost keeps
// "apart" pairs separate above all, then group sizes even, then each
// position (T/H/M/R) and each class spread evenly across groups.
// Before that, every group is seeded with one officer and one key holder (and
// whoever must go with them), so each group has both whenever enough signed up.
// Then players are swapped until each group can dispel everything, if possible,
// and last to separate those who reserved the same item.
// Sign-ups that don't fit in groupCount groups of groupSize go to the bench,
// those who aren't confirmed first.
export function suggestGroups(
  players: GroupPlayer[],
  groupCount: number,
  rules: GroupRule[],
  officers: string[] = [],
  groupSize = Infinity,
  keyHolders: string[] = [],
  needDispels = true
): Suggestion {
  const count = Math.max(1, Math.floor(groupCount));
  const isOfficer = nameMatcher(officers);
  const hasKey = nameMatcher(keyHolders);
  const benched = pickBench(players, players.length - count * groupSize, rules, isOfficer, hasKey, count, needDispels);
  const active = players.filter((p) => !benched.has(p.signupID));
  const capacity = Math.ceil(active.length / count);
  const apart = apartPairs(active, rules);
  const clusters = togetherClusters(active, rules);

  const rank = (cluster: GroupPlayer[]) =>
    Math.min(...cluster.map((p) => POSITIONS.indexOf(positionOf(p.role, p.class))));
  // Players bound by a rule go first, while every group still has room.
  const bound = (cluster: GroupPlayer[]) => cluster.length > 1 || apart.has(cluster[0].signupID);
  clusters.sort(
    (a, b) =>
      Number(bound(b)) - Number(bound(a)) ||
      rank(a) - rank(b) ||
      b.length - a.length ||
      (a[0].class ?? "").localeCompare(b[0].class ?? "") ||
      a[0].signupID - b[0].signupID
  );

  const groups: GroupPlayer[][] = Array.from({ length: count }, () => []);
  const assignment = new Map<number, number>([...benched].map((id) => [id, BENCH]));

  const seeded = new Set<GroupPlayer[]>();
  const seed = (cluster: GroupPlayer[], index: number) => {
    seeded.add(cluster);
    groups[index].push(...cluster);
    for (const p of cluster) assignment.set(p.signupID, index + 1);
  };
  // Puts one cluster matching `has` in every group that has none yet, without
  // breaking an "apart" rule or overfilling the group.
  const seedEach = (has: (name: string) => boolean) => {
    const matches = (cluster: GroupPlayer[]) => cluster.some((p) => has(p.name));
    const open = groups.map((_, index) => index).filter((index) => !matches(groups[index]));
    const candidates = clusters.filter((cluster) => !seeded.has(cluster) && matches(cluster));
    const fits = (index: number, cluster: GroupPlayer[]) =>
      groups[index].length === 0 ||
      (groups[index].length + cluster.length <= capacity &&
        !cluster.some((p) => groups[index].some((member) => apart.get(p.signupID)?.has(member.signupID))));
    for (const [index, cluster] of matchClusters(open, candidates, fits)) seed(cluster, index);
  };
  // Clusters with both come first, each in its own group, so that the other
  // officers and keys are left for the groups that still need them.
  clusters
    .filter((cluster) => cluster.some((p) => isOfficer(p.name)) && cluster.some((p) => hasKey(p.name)))
    .slice(0, count)
    .forEach(seed);
  seedEach(isOfficer);
  seedEach(hasKey);

  for (const cluster of clusters) {
    if (seeded.has(cluster)) continue;
    let best = 0;
    let bestCost = Infinity;
    groups.forEach((group, index) => {
      let cost = 0;
      for (const p of cluster) {
        const avoid = apart.get(p.signupID);
        const pos = positionOf(p.role, p.class);
        for (const member of group) {
          if (avoid?.has(member.signupID)) cost += 10000;
          if (positionOf(member.role, member.class) === pos) cost += 10;
          if ((member.class ?? "") === (p.class ?? "")) cost += 4;
        }
      }
      cost += Math.max(0, group.length + cluster.length - capacity) * 500;
      cost += group.length;
      if (cost < bestCost) {
        bestCost = cost;
        best = index;
      }
    });
    groups[best].push(...cluster);
    for (const p of cluster) assignment.set(p.signupID, best + 1);
  }

  const byGroup = groups.map((_, index) => clusters.filter((c) => assignment.get(c[0].signupID) === index + 1));
  if (needDispels) coverDispels(byGroup, capacity, apart, [isOfficer, hasKey]);
  separateReserves(byGroup, apart, [isOfficer, hasKey], needDispels);
  byGroup.forEach((group, index) => {
    for (const p of group.flat()) assignment.set(p.signupID, index + 1);
  });

  return {
    assignment,
    warnings: [
      ...checkRules(players, assignment, rules),
      ...checkOfficers(players, assignment, officers),
      ...checkKeys(players, assignment, keyHolders),
      ...(needDispels ? checkDispels(players, assignment) : []),
    ],
  };
}

const groupLabel = (group: number) => (group === BENCH ? "bench" : `group ${group}`);

// Which rules the given split breaks (only rules whose players both signed up).
export function checkRules(players: GroupPlayer[], assignment: Map<number, number>, rules: GroupRule[]): string[] {
  const byName = indexByName(players);
  const warnings: string[] = [];
  for (const rule of rules) {
    const as = byName.get(key(rule.playerA)) ?? [];
    const bs = byName.get(key(rule.playerB)) ?? [];
    if (!as.length || !bs.length) continue;
    for (const a of as) {
      for (const b of bs) {
        if (a.signupID === b.signupID) continue;
        const ga = assignment.get(a.signupID) ?? 0;
        const gb = assignment.get(b.signupID) ?? 0;
        if (!ga || !gb) continue;
        if (rule.kind === "together" && ga !== gb) {
          warnings.push(`${a.name} and ${b.name} should be together (${groupLabel(ga)} and ${groupLabel(gb)}).`);
        } else if (rule.kind === "apart" && ga === gb && ga !== BENCH) {
          warnings.push(`${a.name} and ${b.name} should be apart (both in group ${ga}).`);
        }
      }
    }
  }
  return [...new Set(warnings)];
}

// Groups that have players but no one from the list.
function groupsWithout(players: GroupPlayer[], assignment: Map<number, number>, list: string[]): number[] {
  const listed = nameMatcher(list);
  const covered = new Map<number, boolean>();
  for (const p of players) {
    const group = assignment.get(p.signupID) ?? 0;
    if (group && group !== BENCH) covered.set(group, covered.get(group) || listed(p.name));
  }
  return [...covered]
    .filter(([, has]) => !has)
    .map(([group]) => group)
    .sort((a, b) => a - b);
}

// Silent while the list is empty.
export function checkOfficers(players: GroupPlayer[], assignment: Map<number, number>, officers: string[]): string[] {
  if (!officers.length) return [];
  return groupsWithout(players, assignment, officers).map((group) => `Group ${group} has no officer.`);
}

// Silent while the list is empty.
export function checkKeys(players: GroupPlayer[], assignment: Map<number, number>, keyHolders: string[]): string[] {
  if (!keyHolders.length) return [];
  return groupsWithout(players, assignment, keyHolders).map((group) => `Group ${group} has no key.`);
}

const LAST_RESORT: Record<string, string> = { druid: "a druid tank", warlock: "a felhunter" };

const DISPELLERS: Record<Dispel, string> = {
  magic: "a priest or paladin",
  curse: "a mage or druid",
  poison: "a druid, paladin or shaman",
  disease: "a priest, paladin or shaman",
};

export function checkDispels(players: GroupPlayer[], assignment: Map<number, number>): string[] {
  const groups = new Map<number, GroupPlayer[]>();
  for (const p of players) {
    const group = assignment.get(p.signupID) ?? 0;
    if (group && group !== BENCH) groups.set(group, [...(groups.get(group) ?? []), p]);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .flatMap(([group, members]) => {
      const { missing, lastResort } = dispelGaps(members);
      return [
        ...missing.map((d) => `Group ${group} can't dispel ${d} (needs ${DISPELLERS[d]}).`),
        ...lastResort.map((d) => {
          const by = members.find((p) => lastResortDispelsOf(p).includes(d));
          return `Group ${group} only has ${LAST_RESORT[(by?.class ?? "").trim().toLowerCase()]} to dispel ${d}.`;
        }),
      ];
    });
}

// WoW invite macros for a list of character names. A macro is capped at 255
// characters, so long lists are split. Same as the bot's raidGroups.inviteMacros.
export function inviteMacros(names: string[]): string[] {
  const wrap = (list: string[]) =>
    "/run for _, m in pairs({" + list.map((n) => `"${n}"`).join(",") + "}) do InviteUnit(m) end";
  const macros: string[] = [];
  let current: string[] = [];
  for (const name of names) {
    if (current.length && wrap([...current, name]).length > 255) {
      macros.push(wrap(current));
      current = [];
    }
    current.push(name);
  }
  if (current.length) macros.push(wrap(current));
  return macros;
}
