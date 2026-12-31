import { test } from "node:test";
import assert from "node:assert/strict";
import { raidToday } from "../src/lib/raidToday.ts";

test("a raid day lasts until midnight Pacific, winter and summer", () => {
  // 8:19 PM Eastern on Dec 30, already Dec 31 in UTC
  assert.equal(raidToday(new Date("2026-12-31T01:19:26Z")), "2026-12-30");
  assert.equal(raidToday(new Date("2026-12-31T07:59:59Z")), "2026-12-30");
  assert.equal(raidToday(new Date("2026-12-31T08:00:00Z")), "2026-12-31");
  assert.equal(raidToday(new Date("2026-07-05T06:59:59Z")), "2026-07-04");
  assert.equal(raidToday(new Date("2026-07-05T07:00:00Z")), "2026-07-05");
});
