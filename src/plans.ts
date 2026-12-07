/* === TURER === */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore/lite"
import { db } from "./firebase.ts"
import { ACTIVITIES, getActivity } from "./activities.ts"
import { canJoin, findOverlaps, formatTime, groupByDay, joinNames, startOfToday } from "./plan-logic.ts"
import { getCurrentUser } from "./session.ts"
import { el, make, runOnce } from "./ui.ts"
import { validatePlan } from "./validation.ts"
import type { Dog, Join, Plan, PlanInput } from "./types.ts"

const plansRef = collection(db, "plans")

/* == LESE OG SKRIVE == */
// Trips from today and forward, earliest first
export async function listUpcomingPlans(now: Date): Promise<Plan[]> {
  const snap = await getDocs(query(plansRef, where("startAt", ">=", startOfToday(now)), orderBy("startAt")))
  return snap.docs.map((d) => ({ ...d.data(), id: d.id, startAt: (d.data().startAt as Timestamp).toDate() }) as Plan)
}

// The trip and the owner's phone number are saved together, so there is never a trip without a number
export async function createPlan(owner: { uid: string; name: string; phone: string }, input: PlanInput): Promise<void> {
  const planRef = doc(plansRef)
  const batch = writeBatch(db)
  batch.set(planRef, { ...input, ownerUid: owner.uid, ownerName: owner.name })
  batch.set(doc(planRef, "contacts", owner.uid), { phone: owner.phone })
  await batch.commit()
}

export async function updatePlan(id: string, input: PlanInput): Promise<void> {
  await updateDoc(doc(plansRef, id), { ...input })
}

// Firestore does not delete what is inside a document, so joins and phone numbers go first
export async function deletePlan(id: string): Promise<void> {
  const planRef = doc(plansRef, id)
  const [joins, contacts] = await Promise.all([
    getDocs(collection(planRef, "joins")),
    getDocs(collection(planRef, "contacts")),
  ])
  const batch = writeBatch(db)
  for (const d of [...joins.docs, ...contacts.docs]) batch.delete(d.ref)
  batch.delete(planRef)
  await batch.commit()
}

export async function listJoins(planId: string): Promise<Join[]> {
  const snap = await getDocs(collection(plansRef, planId, "joins"))
  return snap.docs.map((d) => d.data() as Join)
}

/* == BLI MED OG TELEFONNUMMER == */
// Joining and sharing your number happen together; the rules only allow the number when the join exists
export async function joinPlan(planId: string, me: { uid: string; name: string; phone: string }, dogName: string | null): Promise<void> {
  const planRef = doc(plansRef, planId)
  const batch = writeBatch(db)
  batch.set(doc(planRef, "joins", me.uid), { joinerUid: me.uid, joinerName: me.name, dogName })
  batch.set(doc(planRef, "contacts", me.uid), { phone: me.phone })
  await batch.commit()
}

export async function leavePlan(planId: string, uid: string): Promise<void> {
  const planRef = doc(plansRef, planId)
  const batch = writeBatch(db)
  batch.delete(doc(planRef, "joins", uid))
  batch.delete(doc(planRef, "contacts", uid))
  await batch.commit()
}

// For someone who joined: the owner's number
export async function getOwnerPhone(planId: string, ownerUid: string): Promise<string | null> {
  const snap = await getDoc(doc(plansRef, planId, "contacts", ownerUid))
  return snap.exists() ? (snap.data().phone as string) : null
}

// For the owner: the number of everyone who joined (uid -> phone)
export async function getJoinerPhones(planId: string, ownerUid: string): Promise<Map<string, string>> {
  const snap = await getDocs(collection(plansRef, planId, "contacts"))
  return new Map(snap.docs.filter((d) => d.id !== ownerUid).map((d) => [d.id, d.data().phone as string]))
}

/* == SKJEMA FOR NY TUR / ENDRE TUR == */
// The form is in index.html. These functions fill it in and save it.
const formBox = el("plan-form-box")
const title = el("plan-form-title")
const form = el<HTMLFormElement>("plan-form")
const activityInput = el<HTMLSelectElement>("plan-activity-input")
const dateInput = el<HTMLInputElement>("plan-date-input")
const timeInput = el<HTMLInputElement>("plan-time-input")
const dogsBox = el("plan-dogs")
const noteInput = el<HTMLTextAreaElement>("plan-note-input")
const error = el("plan-error")
const saveBtn = el<HTMLButtonElement>("plan-save-btn")
const cancelBtn = el<HTMLButtonElement>("plan-cancel-btn")

let editing: Plan | null = null

activityInput.append(...ACTIVITIES.map((a) => new Option(a.name, a.id)))

const pad = (n: number) => String(n).padStart(2, "0")

// Empty form for a new trip, or filled in to edit one
export function fillPlanForm(plan: Plan | null, myDogs: Dog[]): void {
  editing = plan
  form.reset()
  title.textContent = plan ? "Endre tur" : "Ny tur"
  formBox.hidden = !plan // hidden until "Legg inn en tur" or "Endre" is pressed
  error.textContent = ""

  const dogNames = new Set(plan?.dogNames ?? [])
  dogsBox.replaceChildren(
    ...(myDogs.length
      ? myDogs.map((dog) => {
          const label = make("label", "radio")
          const box = make("input")
          box.type = "checkbox"
          box.value = dog.name
          box.checked = dogNames.has(dog.name)
          label.append(box, ` ${dog.name}`)
          return label
        })
      : [make("p", "muted", "Du har ingen hunder ennå. Du kan legge til en under «Mine hunder».")]),
  )

  if (plan) {
    const d = plan.startAt
    activityInput.value = plan.activityId
    dateInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    timeInput.value = `${pad(d.getHours())}:${pad(d.getMinutes())}`
    noteInput.value = plan.note
  }
}

// Always an empty form, so "Lagre tur" never overwrites a trip you were editing
export function openNewPlanForm(myDogs: Dog[]): void {
  fillPlanForm(null, myDogs)
  formBox.hidden = false
  formBox.scrollIntoView({ behavior: "smooth" })
}

// Call once. onSaved runs after a trip is saved.
export function setupPlanForm(onSaved: () => void, getMyDogs: () => Dog[]): void {
  cancelBtn.addEventListener("click", () => fillPlanForm(null, getMyDogs()))

  async function save(): Promise<void> {
    error.textContent = ""
    const user = getCurrentUser()
    if (!user?.phone) return
    const input: PlanInput = {
      activityId: activityInput.value,
      // Empty date or time gives an invalid date, which validatePlan reports
      startAt: new Date(`${dateInput.value}T${timeInput.value}`),
      dogNames: [...dogsBox.querySelectorAll<HTMLInputElement>("input:checked")].map((box) => box.value),
      note: noteInput.value.trim(),
    }
    const problem = validatePlan(input, new Date())
    if (problem) {
      error.textContent = problem
      return
    }
    try {
      if (editing) await updatePlan(editing.id, input)
      else await createPlan({ uid: user.uid, name: user.name, phone: user.phone }, input)
    } catch {
      error.textContent = "Noe gikk galt. Prøv igjen."
      return
    }
    fillPlanForm(null, getMyDogs())
    onSaved()
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault()
    runOnce(saveBtn, save)
  })
}

/* == TIDSLINJE == */
function whoText(name: string, dogNames: string[]): string {
  return dogNames.length ? `${name} med ${joinNames(dogNames)}` : name
}

// Clickable number: on a phone it opens Ring/SMS
function phoneLink(phone: string): HTMLElement {
  const link = make("a", "trip-phone", `📞 ${phone}`)
  link.href = `tel:${phone}`
  return link
}

function button(text: string, className: string, onClick: (btn: HTMLButtonElement) => void): HTMLButtonElement {
  const btn = make("button", `btn btn-small ${className}`, text)
  btn.type = "button"
  btn.addEventListener("click", () => onClick(btn))
  return btn
}

export interface TimelineData {
  plans: Plan[]
  joinsByPlan: Map<string, Join[]>
  phonesByPlan: Map<string, Map<string, string>> // plan id -> (uid -> phone), only numbers I may see
  me: { uid: string }
  myDogs: Dog[]
}

export interface TimelineActions {
  onEdit: (plan: Plan) => void
  onDelete: (plan: Plan) => void
  onJoin: (plan: Plan, dogName: string | null) => Promise<void>
  onLeave: (plan: Plan) => Promise<void>
}

export function renderTimeline(container: HTMLElement, data: TimelineData, actions: TimelineActions): void {
  const { plans, joinsByPlan, phonesByPlan, me, myDogs } = data
  if (plans.length === 0) {
    const empty = make("div", "empty")
    const addBtn = make("button", "btn btn-primary", "Legg inn tur")
    addBtn.type = "button"
    addBtn.addEventListener("click", () => openNewPlanForm(myDogs))
    empty.append(make("p", "", "Ingen turer planlagt ennå. Legg inn den første!"), addBtn)
    container.replaceChildren(empty)
    return
  }

  const joinedIds = new Set(
    plans.filter((plan) => joinsByPlan.get(plan.id)?.some((j) => j.joinerUid === me.uid)).map((plan) => plan.id),
  )
  const overlaps = findOverlaps(plans, me.uid, joinedIds)
  const now = new Date()

  const days = groupByDay(plans).map((day) => {
    const section = make("section", "trip-day")
    section.append(make("h3", "trip-day-label", day.label))
    for (const plan of day.plans) {
      const phones = phonesByPlan.get(plan.id) ?? new Map<string, string>()
      const card = make("article", "trip")
      if (overlaps.others.has(plan.id)) card.classList.add("trip-overlap")
      const body = make("div", "trip-body")

      const ownerLine = make("p", "", whoText(plan.ownerName, plan.dogNames))
      const ownerPhone = phones.get(plan.ownerUid)
      if (ownerPhone && plan.ownerUid !== me.uid) ownerLine.append(" ", phoneLink(ownerPhone))
      body.append(make("h4", "", getActivity(plan.activityId)?.name ?? plan.activityId), ownerLine)

      for (const join of joinsByPlan.get(plan.id) ?? []) {
        const line = make("p", "muted", `+ ${whoText(join.joinerName, join.dogName ? [join.dogName] : [])}`)
        const joinerPhone = phones.get(join.joinerUid)
        if (joinerPhone) line.append(" ", phoneLink(joinerPhone))
        body.append(line)
      }
      if (plan.note) body.append(make("p", "trip-note", `«${plan.note}»`))
      const together = overlaps.mine.get(plan.id)
      if (together) body.append(make("span", "trip-badge", `${together.join(", ")} går samtidig`))

      const row = make("div", "dog-actions")
      if (plan.ownerUid === me.uid) {
        row.append(
          button("Endre", "btn-secondary", () => actions.onEdit(plan)),
          button("Slett", "btn-danger", () => actions.onDelete(plan)),
        )
      } else if (joinedIds.has(plan.id)) {
        row.append(button("Ikke bli med likevel", "btn-secondary", (btn) => runOnce(btn, () => actions.onLeave(plan))))
      } else if (canJoin(plan, me.uid, false, now)) {
        let dogSelect: HTMLSelectElement | null = null
        if (myDogs.length) {
          dogSelect = make("select", "trip-dog-select")
          dogSelect.setAttribute("aria-label", "Hvilken hund blir med?")
          dogSelect.append(new Option("Ingen hund", ""), ...myDogs.map((dog) => new Option(dog.name, dog.name)))
          row.append(dogSelect)
        }
        row.append(
          button("Bli med", "btn-primary", (btn) => runOnce(btn, () => actions.onJoin(plan, dogSelect?.value || null))),
        )
      }
      if (row.childElementCount) body.append(row)

      card.append(make("time", "trip-time", formatTime(plan.startAt)), body)
      section.append(card)
    }
    return section
  })
  container.replaceChildren(...days)
}
