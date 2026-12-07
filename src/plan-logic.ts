/* === TURLOGIKK === */
// Dates and "går samtidig" checks. No Firebase here, so it is easy to test.

import type { Plan } from "./types.ts"

export const OVERLAP_MINUTES = 60

type Timing = Pick<Plan, "activityId" | "startAt">

/* == DATOER == */
export function startOfToday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

// "Lørdag 6. desember"
export function formatDayLabel(date: Date): string {
  const text = new Intl.DateTimeFormat("nb-NO", { weekday: "long", day: "numeric", month: "long" }).format(date)
  return text.charAt(0).toUpperCase() + text.slice(1).replace(",", "")
}

// "09:05"
export function formatTime(date: Date): string {
  return date.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" })
}

// Sorts plans by time and puts them in one group per day
export function groupByDay(plans: Plan[]): { label: string; plans: Plan[] }[] {
  const sorted = [...plans].sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
  const groups: { key: string; label: string; plans: Plan[] }[] = []
  for (const plan of sorted) {
    const key = startOfToday(plan.startAt).toISOString()
    const last = groups[groups.length - 1]
    if (last && last.key === key) {
      last.plans.push(plan)
    } else {
      groups.push({ key, label: formatDayLabel(plan.startAt), plans: [plan] })
    }
  }
  return groups.map(({ label, plans }) => ({ label, plans }))
}

// ["Rex", "Luna", "Bo"] -> "Rex, Luna og Bo"
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("")
  return `${names.slice(0, -1).join(", ")} og ${names[names.length - 1]}`
}

/* == GÅR SAMTIDIG == */
// Same place and at most 60 minutes apart (works across midnight too)
export function isOverlapping(a: Timing, b: Timing): boolean {
  if (a.activityId !== b.activityId) return false
  const diffMinutes = Math.abs(a.startAt.getTime() - b.startAt.getTime()) / 60000
  return diffMinutes <= OVERLAP_MINUTES
}

// "Mine" = plans I own or have joined.
// mine: my plan id -> names of other owners going at the same time
// others: ids of other people's plans that overlap with one of mine
export function findOverlaps(
  plans: Plan[],
  myUid: string,
  joinedPlanIds: Set<string>,
): { mine: Map<string, string[]>; others: Set<string> } {
  const isMine = (plan: Plan) => plan.ownerUid === myUid || joinedPlanIds.has(plan.id)
  const myPlans = plans.filter(isMine)
  const otherPlans = plans
    .filter((plan) => !isMine(plan))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())

  const mine = new Map<string, string[]>()
  const others = new Set<string>()
  for (const my of myPlans) {
    const names: string[] = []
    for (const other of otherPlans) {
      if (!isOverlapping(my, other)) continue
      others.add(other.id)
      if (!names.includes(other.ownerName)) names.push(other.ownerName)
    }
    if (names.length > 0) mine.set(my.id, names)
  }
  return { mine, others }
}

/* == BLI MED == */
export function canJoin(plan: Plan, myUid: string, alreadyJoined: boolean, now: Date): boolean {
  if (plan.ownerUid === myUid) return false
  if (alreadyJoined) return false
  return plan.startAt > now
}
