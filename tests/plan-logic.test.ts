import { test } from "node:test"
import assert from "node:assert/strict"
import {
  isOverlapping,
  findOverlaps,
  startOfToday,
  groupByDay,
  formatTime,
  canJoin,
  joinNames,
} from "../src/plan-logic.ts"
import type { Plan } from "../src/types.ts"

// Small helper to build a Plan for tests (local time)
function p(id: string, ownerUid: string, ownerName: string, activityId: string, iso: string): Plan {
  return { id, ownerUid, ownerName, activityId, startAt: new Date(iso), dogNames: [], note: "" }
}

test("isOverlapping: same place within 60 minutes", () => {
  const a = p("a", "u1", "A", "ladestien", "2026-12-06T12:00:00")
  assert.equal(isOverlapping(a, p("b", "u2", "B", "ladestien", "2026-12-06T12:30:00")), true)
  assert.equal(isOverlapping(a, p("b", "u2", "B", "ladestien", "2026-12-06T13:00:00")), true)
  assert.equal(isOverlapping(a, p("b", "u2", "B", "ladestien", "2026-12-06T13:01:00")), false)
  assert.equal(isOverlapping(a, p("b", "u2", "B", "bymarka", "2026-12-06T12:00:00")), false)
})

test("overlap across midnight", () => {
  const a = p("a", "u1", "A", "ladestien", "2026-12-06T23:30:00")
  const b = p("b", "u2", "B", "ladestien", "2026-12-07T00:15:00")
  assert.equal(isOverlapping(a, b), true)
})

test("findOverlaps marks my plans and the others that overlap", () => {
  const mine = p("A", "me", "Meg M.", "ladestien", "2026-12-06T12:30:00")
  const ola = p("B", "ola", "Ola N.", "ladestien", "2026-12-06T12:00:00")
  const kari = p("C", "kari", "Kari K.", "bymarka", "2026-12-06T12:00:00")
  const result = findOverlaps([mine, ola, kari], "me", new Set())
  assert.deepEqual(result.mine.get("A"), ["Ola N."])
  assert.equal(result.others.has("B"), true)
  assert.equal(result.others.has("C"), false)
})

test("findOverlaps counts joined plans as mine", () => {
  const joined = p("J", "ola", "Ola N.", "bymarka", "2026-12-06T10:00:00")
  const kari = p("C", "kari", "Kari K.", "bymarka", "2026-12-06T10:30:00")
  const result = findOverlaps([joined, kari], "me", new Set(["J"]))
  assert.deepEqual(result.mine.get("J"), ["Kari K."])
  assert.equal(result.others.has("C"), true)
})

test("findOverlaps ignores my own plans against each other", () => {
  const a = p("A", "me", "Meg M.", "ladestien", "2026-12-06T12:00:00")
  const b = p("B", "me", "Meg M.", "ladestien", "2026-12-06T12:00:00")
  const result = findOverlaps([a, b], "me", new Set())
  assert.equal(result.mine.size, 0)
  assert.equal(result.others.size, 0)
})

test("startOfToday gives local midnight", () => {
  const d = startOfToday(new Date("2026-12-06T15:20:00"))
  assert.equal(d.getTime(), new Date("2026-12-06T00:00:00").getTime())
})

test("groupByDay sorts and groups by local date", () => {
  const groups = groupByDay([
    p("3", "u", "U", "ladestien", "2026-12-07T10:00:00"),
    p("2", "u", "U", "ladestien", "2026-12-06T14:00:00"),
    p("1", "u", "U", "ladestien", "2026-12-06T09:00:00"),
  ])
  assert.equal(groups.length, 2)
  assert.equal(groups[0].label, "Søndag 6. desember")
  assert.deepEqual(groups[0].plans.map((x) => x.id), ["1", "2"])
  assert.deepEqual(groups[1].plans.map((x) => x.id), ["3"])
})

test("formatTime gives HH:MM", () => {
  assert.equal(formatTime(new Date("2026-12-06T09:05:00")), "09:05")
})

test("canJoin rules", () => {
  const now = new Date("2026-12-06T12:00:00")
  const tomorrow = p("T", "ola", "Ola N.", "ladestien", "2026-12-07T12:00:00")
  assert.equal(canJoin({ ...tomorrow, ownerUid: "me" }, "me", false, now), false)
  assert.equal(canJoin(tomorrow, "me", true, now), false)
  assert.equal(canJoin(p("S", "ola", "Ola N.", "ladestien", "2026-12-06T11:59:00"), "me", false, now), false)
  assert.equal(canJoin(tomorrow, "me", false, now), true)
})

test("joinNames: Norwegian list with og", () => {
  assert.equal(joinNames([]), "")
  assert.equal(joinNames(["Rex"]), "Rex")
  assert.equal(joinNames(["Rex", "Luna"]), "Rex og Luna")
  assert.equal(joinNames(["Rex", "Luna", "Bo"]), "Rex, Luna og Bo")
})
