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
};

export type GroupRule = { kind: "together" | "apart"; playerA: string; playerB: string };

// GoodBot stores tank/healer/dps/caster; hunters are the ranged "dps".
// Same mapping as the bot's functions/raidGroups.js.
export function positionOf(role: string | null, klass: string | null): Position {
  const r = (role ?? "").toLowerCase();
  if (r === "tank" || r === "healer") return r;
  if (r === "caster") return "ranged";
  return (klass ?? "").toLowerCase() === "hunter" ? "ranged" : "melee";
}

const key = (name: string) => name.trim().toLowerCase();

// Tells whether a character name is on the guild's Officers list.
export function officerMatcher(officers: string[]): (name: string) => boolean {
  const names = new Set(officers.map(key));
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

// Who sits out when there are too many sign-ups: the latest to sign up, taking
// damage dealers before tanks and healers, and officers or players with a
// "together" partner only when no one else is left.
function pickBench(
  players: GroupPlayer[],
  extra: number,
  rules: GroupRule[],
  isOfficer: (name: string) => boolean
): Set<number> {
  if (extra <= 0) return new Set();
  const paired = new Set(
    togetherClusters(players, rules)
      .filter((cluster) => cluster.length > 1)
      .flatMap((cluster) => cluster.map((p) => p.signupID))
  );
  const keep = (p: GroupPlayer) => {
    if (isOfficer(p.name)) return 3;
    if (paired.has(p.signupID)) return 2;
    return ["tank", "healer"].includes(positionOf(p.role, p.class)) ? 1 : 0;
  };
  const order = players.slice().sort((a, b) => keep(a) - keep(b) || b.signupID - a.signupID);
  return new Set(order.slice(0, extra).map((p) => p.signupID));
}

export type Suggestion = { assignment: Map<number, number>; warnings: string[] };

// Greedy: place the hardest pieces first (players bound by a rule, then tanks,
// then healers, then bigger clusters), each into the group where it costs least. Cost keeps
// "apart" pairs separate above all, then group sizes even, then each
// position (T/H/M/R) and each class spread evenly across groups.
// Before that, every group is seeded with one officer (and whoever must go
// with them), so each group has one whenever enough officers signed up.
// Sign-ups that don't fit in groupCount groups of groupSize go to the bench.
export function suggestGroups(
  players: GroupPlayer[],
  groupCount: number,
  rules: GroupRule[],
  officers: string[] = [],
  groupSize = Infinity
): Suggestion {
  const count = Math.max(1, Math.floor(groupCount));
  const isOfficer = officerMatcher(officers);
  const benched = pickBench(players, players.length - count * groupSize, rules, isOfficer);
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

  const seeds = clusters.filter((cluster) => cluster.some((p) => isOfficer(p.name))).slice(0, count);
  seeds.forEach((cluster, index) => {
    groups[index].push(...cluster);
    for (const p of cluster) assignment.set(p.signupID, index + 1);
  });

  for (const cluster of clusters) {
    if (seeds.includes(cluster)) continue;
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

  return {
    assignment,
    warnings: [...checkRules(players, assignment, rules), ...checkOfficers(players, assignment, officers)],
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

// Groups that have players but no officer. Silent while the list is empty.
export function checkOfficers(players: GroupPlayer[], assignment: Map<number, number>, officers: string[]): string[] {
  if (!officers.length) return [];
  const isOfficer = officerMatcher(officers);
  const hasOfficer = new Map<number, boolean>();
  for (const p of players) {
    const group = assignment.get(p.signupID) ?? 0;
    if (group && group !== BENCH) hasOfficer.set(group, hasOfficer.get(group) || isOfficer(p.name));
  }
  return [...hasOfficer]
    .filter(([, has]) => !has)
    .map(([group]) => group)
    .sort((a, b) => a - b)
    .map((group) => `Group ${group} has no officer.`);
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
