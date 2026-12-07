/* === TURER === */

import {
  collection,
  doc,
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
import { findOverlaps, formatTime, groupByDay, joinNames, startOfToday } from "./plan-logic.ts"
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

export function openNewPlanForm(): void {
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

export function renderTimeline(
  container: HTMLElement,
  plans: Plan[],
  joinsByPlan: Map<string, Join[]>,
  me: { uid: string },
  onEdit: (plan: Plan) => void,
  onDelete: (plan: Plan) => void,
): void {
  if (plans.length === 0) {
    const empty = make("div", "empty")
    const addBtn = make("button", "btn btn-primary", "Legg inn tur")
    addBtn.type = "button"
    addBtn.addEventListener("click", openNewPlanForm)
    empty.append(make("p", "", "Ingen turer planlagt ennå. Legg inn den første!"), addBtn)
    container.replaceChildren(empty)
    return
  }

  const joinedIds = new Set(
    plans.filter((plan) => joinsByPlan.get(plan.id)?.some((j) => j.joinerUid === me.uid)).map((plan) => plan.id),
  )
  const overlaps = findOverlaps(plans, me.uid, joinedIds)

  const days = groupByDay(plans).map((day) => {
    const section = make("section", "trip-day")
    section.append(make("h3", "trip-day-label", day.label))
    for (const plan of day.plans) {
      const card = make("article", "trip")
      if (overlaps.others.has(plan.id)) card.classList.add("trip-overlap")
      const body = make("div", "trip-body")
      body.append(
        make("h4", "", getActivity(plan.activityId)?.name ?? plan.activityId),
        make("p", "", whoText(plan.ownerName, plan.dogNames)),
      )
      for (const join of joinsByPlan.get(plan.id) ?? []) {
        body.append(make("p", "muted", `+ ${whoText(join.joinerName, join.dogName ? [join.dogName] : [])}`))
      }
      if (plan.note) body.append(make("p", "trip-note", `«${plan.note}»`))
      const together = overlaps.mine.get(plan.id)
      if (together) body.append(make("span", "trip-badge", `${together.join(", ")} går samtidig`))

      if (plan.ownerUid === me.uid) {
        const actions = make("div", "dog-actions")
        const editBtn = make("button", "btn btn-secondary btn-small", "Endre")
        const deleteBtn = make("button", "btn btn-danger btn-small", "Slett")
        editBtn.type = "button"
        deleteBtn.type = "button"
        editBtn.addEventListener("click", () => onEdit(plan))
        deleteBtn.addEventListener("click", () => onDelete(plan))
        actions.append(editBtn, deleteBtn)
        body.append(actions)
      }
      card.append(make("time", "trip-time", formatTime(plan.startAt)), body)
      section.append(card)
    }
    return section
  })
  container.replaceChildren(...days)
}
