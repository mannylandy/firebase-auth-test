/* === IMPORT === */
import "./style.css"
import { onAuthStateChanged, type User } from "firebase/auth"
import { auth } from "./firebase.ts"
import { registerUser, signIn, signOutUser, getMyProfile, savePhone } from "./auth.ts"
import { getCurrentUser, setCurrentUser } from "./session.ts"
import { authErrorMessage, isValidPhone, shortName } from "./validation.ts"
import { el, errorCode, make, runOnce } from "./ui.ts"
import { deleteDog, fillDogForm, listDogs, listMyDogs, renderDogCard, setupDogForm } from "./dogs.ts"
import { deletePlan, fillPlanForm, getJoinerPhones, getOwnerPhone, joinPlan, leavePlan, listJoins, listUpcomingPlans, openNewPlanForm, renderTimeline, setupPlanForm } from "./plans.ts"
import { getActivity } from "./activities.ts"
import type { Dog, Join, Plan, UserProfile } from "./types.ts"

/* === UI - DOM-ELEMENTER === */
const loggedOutView = el("logged-out-view")
const phoneView = el("phone-view")
const mainNav = el("main-nav")
const heroAddTripBtn = el<HTMLButtonElement>("hero-add-trip-btn")

const authForm = el<HTMLFormElement>("auth-form")
const tabSignIn = el<HTMLButtonElement>("tab-sign-in")
const tabRegister = el<HTMLButtonElement>("tab-register")
const registerFields = el("register-fields")
const authSubmitBtn = el<HTMLButtonElement>("auth-submit-btn")
const authError = el("auth-error")
const firstNameInput = el<HTMLInputElement>("first-name-input")
const lastNameInput = el<HTMLInputElement>("last-name-input")
const phoneInput = el<HTMLInputElement>("phone-input")
const emailInput = el<HTMLInputElement>("email-input")
const passwordInput = el<HTMLInputElement>("password-input")

const phoneForm = el<HTMLFormElement>("phone-form")
const missingPhoneInput = el<HTMLInputElement>("missing-phone-input")
const phoneError = el("phone-error")

const views = {
  trips: el("trips-view"),
  "my-dogs": el("my-dogs-view"),
  "all-dogs": el("all-dogs-view"),
}
export type ViewName = keyof typeof views

/* === VISNINGER === */
// Shows one view and marks the matching menu button
export function showView(name: ViewName): void {
  loggedOutView.style.display = "none"
  phoneView.style.display = "none"
  mainNav.style.display = "flex"
  heroAddTripBtn.style.display = "inline-block"
  for (const [key, section] of Object.entries(views)) {
    section.style.display = key === name ? "block" : "none"
  }
  document.querySelectorAll<HTMLElement>(".nav-btn[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === name)
  })
  loadView(name)
}

/* === TURER PÅ SIDEN === */
const timeline = el("timeline")
let myDogs: Dog[] = [] // for the dog checkboxes in the trip form

async function refreshTrips(): Promise<void> {
  const user = getCurrentUser()
  if (!user) return
  let plans: Plan[]
  let dogs: Dog[]
  let joins: Join[][]
  let phones: Map<string, string>[]
  try {
    ;[plans, dogs] = await Promise.all([listUpcomingPlans(new Date()), listMyDogs(user.uid)])
    joins = await Promise.all(plans.map((plan) => listJoins(plan.id)))
    // Only fetch numbers the rules let me see: my trip partners'
    phones = await Promise.all(
      plans.map(async (plan, i) => {
        if (plan.ownerUid === user.uid) return joins[i].length ? getJoinerPhones(plan.id, user.uid) : new Map()
        if (!joins[i].some((j) => j.joinerUid === user.uid)) return new Map()
        const phone = await getOwnerPhone(plan.id, plan.ownerUid)
        return new Map(phone ? [[plan.ownerUid, phone]] : [])
      }),
    )
  } catch {
    timeline.replaceChildren(make("p", "empty", "Klarte ikke å hente turene. Prøv igjen senere."))
    return
  }
  if (getCurrentUser()?.uid !== user.uid) return // logged out while loading
  myDogs = dogs
  if (el("plan-form-box").hidden) fillPlanForm(null, myDogs)
  renderTimeline(
    timeline,
    {
      plans,
      joinsByPlan: new Map(plans.map((plan, i) => [plan.id, joins[i]])),
      phonesByPlan: new Map(plans.map((plan, i) => [plan.id, phones[i]])),
      me: user,
      myDogs,
    },
    { onEdit: editPlan, onDelete: removePlan, onJoin: joinTrip, onLeave: leaveTrip },
  )
}

async function joinTrip(plan: Plan, dogName: string | null): Promise<void> {
  const user = getCurrentUser()
  if (!user?.phone) return
  try {
    await joinPlan(plan.id, { uid: user.uid, name: user.name, phone: user.phone }, dogName)
  } catch {
    alert("Klarte ikke å bli med. Prøv igjen.")
    return
  }
  await refreshTrips()
}

async function leaveTrip(plan: Plan): Promise<void> {
  const user = getCurrentUser()
  if (!user) return
  try {
    await leavePlan(plan.id, user.uid)
  } catch {
    alert("Noe gikk galt. Prøv igjen.")
    return
  }
  await refreshTrips()
}

function editPlan(plan: Plan): void {
  fillPlanForm(plan, myDogs)
  el("plan-form-box").scrollIntoView({ behavior: "smooth" })
}

async function removePlan(plan: Plan): Promise<void> {
  if (!confirm(`Slette turen til ${getActivity(plan.activityId)?.name ?? "stedet"}?`)) return
  try {
    await deletePlan(plan.id)
  } catch {
    alert("Klarte ikke å slette turen. Prøv igjen.")
    return
  }
  refreshTrips()
}

/* === HUNDER PÅ SIDEN === */
const myDogsList = el("my-dogs-list")
const allDogsList = el("all-dogs-list")
const dogsPreview = el("dogs-preview")

function loadView(name: ViewName): void {
  if (name === "trips") {
    refreshTrips()
    loadDogList(dogsPreview, () => listDogs(8), "Ingen hunder i klubben ennå.")
  }
  if (name === "all-dogs") loadDogList(allDogsList, () => listDogs(), "Ingen hunder i klubben ennå.")
  if (name === "my-dogs") {
    fillDogForm(null)
    loadMyDogs()
  }
}

function loadMyDogs(): void {
  const user = getCurrentUser()
  if (!user) return
  loadDogList(myDogsList, () => listMyDogs(user.uid), "Du har ingen hunder ennå. Legg til den første!")
}

// Fills a list with dog cards, or a friendly text when it is empty
async function loadDogList(list: HTMLElement, fetchDogs: () => Promise<Dog[]>, emptyText: string): Promise<void> {
  const uid = getCurrentUser()?.uid
  let dogs: Dog[]
  try {
    dogs = await fetchDogs()
  } catch {
    list.replaceChildren(make("p", "empty", "Klarte ikke å hente hundene. Prøv igjen senere."))
    return
  }
  if (getCurrentUser()?.uid !== uid) return // logged out while loading

  if (dogs.length === 0) {
    const empty = make("div", "empty")
    empty.append(make("p", "", emptyText))
    if (list !== myDogsList) {
      const addBtn = make("button", "btn btn-primary", "Legg til hund")
      addBtn.type = "button"
      addBtn.addEventListener("click", () => showView("my-dogs"))
      empty.append(addBtn)
    }
    list.replaceChildren(empty)
    return
  }
  list.replaceChildren(...dogs.map((dog) => renderDogCard(dog, dog.ownerUid === uid, editDog, removeDog)))
}

function editDog(dog: Dog): void {
  showView("my-dogs")
  fillDogForm(dog)
  el("dog-form").scrollIntoView({ behavior: "smooth" })
}

async function removeDog(dog: Dog): Promise<void> {
  if (!confirm(`Slette ${dog.name}?`)) return
  try {
    await deleteDog(dog.id)
  } catch {
    alert("Klarte ikke å slette hunden. Prøv igjen.")
    return
  }
  const visible = (Object.keys(views) as ViewName[]).find((key) => views[key].style.display === "block")
  if (visible) loadView(visible)
}

function showLoggedOut(): void {
  for (const section of Object.values(views)) section.style.display = "none"
  phoneView.style.display = "none"
  mainNav.style.display = "none"
  heroAddTripBtn.style.display = "none"
  loggedOutView.style.display = "block"
}

function showPhoneView(): void {
  for (const section of Object.values(views)) section.style.display = "none"
  loggedOutView.style.display = "none"
  mainNav.style.display = "flex"
  heroAddTripBtn.style.display = "none"
  phoneView.style.display = "block"
}

// Removes everything from the last user, so nothing is left after logging out
function clearEverything(): void {
  authForm.reset()
  phoneForm.reset()
  authError.textContent = ""
  phoneError.textContent = ""
  fillDogForm(null)
  myDogs = []
  fillPlanForm(null, [])
  for (const id of ["timeline", "dogs-preview", "my-dogs-list", "all-dogs-list"]) {
    el(id).replaceChildren()
  }
}

/* === LOGG INN / REGISTRER === */
let mode: "sign-in" | "register" = "sign-in"

function setMode(newMode: "sign-in" | "register"): void {
  mode = newMode
  tabSignIn.classList.toggle("active", mode === "sign-in")
  tabRegister.classList.toggle("active", mode === "register")
  registerFields.style.display = mode === "register" ? "block" : "none"
  authSubmitBtn.textContent = mode === "register" ? "Registrer deg" : "Logg inn"
  passwordInput.autocomplete = mode === "register" ? "new-password" : "current-password"
  authError.textContent = ""
}

// While registering, the profile is saved after the login is created.
// We wait for that before showing the page.
let registering = false

async function submitAuthForm(): Promise<void> {
  authError.textContent = ""
  const email = emailInput.value.trim()
  const password = passwordInput.value

  if (mode === "register") {
    if (!firstNameInput.value.trim() || !lastNameInput.value.trim()) {
      authError.textContent = "Skriv inn fornavn og etternavn"
      return
    }
    if (!isValidPhone(phoneInput.value)) {
      authError.textContent = "Telefonnummeret må ha 8 siffer"
      return
    }
  }
  if (!email || !password) {
    authError.textContent = "Skriv inn e-post og passord"
    return
  }

  try {
    if (mode === "register") {
      registering = true
      await registerUser({
        firstName: firstNameInput.value,
        lastName: lastNameInput.value,
        phone: phoneInput.value,
        email,
        password,
      })
    } else {
      await signIn(email, password)
    }
  } catch (err) {
    authError.textContent = authErrorMessage(errorCode(err))
  } finally {
    if (registering) {
      registering = false
      if (auth.currentUser) await handleSignedIn(auth.currentUser)
    }
  }
}

async function submitPhoneForm(): Promise<void> {
  phoneError.textContent = ""
  const user = auth.currentUser
  if (!user) return
  if (!isValidPhone(missingPhoneInput.value)) {
    phoneError.textContent = "Telefonnummeret må ha 8 siffer"
    return
  }
  try {
    await savePhone(user.uid, missingPhoneInput.value)
    await handleSignedIn(user)
  } catch {
    phoneError.textContent = "Noe gikk galt. Prøv igjen."
  }
}

/* === UI - HENDELSESLYTTERE === */
tabSignIn.addEventListener("click", () => setMode("sign-in"))
tabRegister.addEventListener("click", () => setMode("register"))
authForm.addEventListener("submit", (event) => {
  event.preventDefault()
  runOnce(authSubmitBtn, submitAuthForm)
})
phoneForm.addEventListener("submit", (event) => {
  event.preventDefault()
  runOnce(phoneForm, submitPhoneForm)
})
el("sign-out-btn").addEventListener("click", () => signOutUser())

// Menu buttons and links with data-view="..." switch view
document.querySelectorAll<HTMLElement>("[data-view]").forEach((node) => {
  node.addEventListener("click", (event) => {
    event.preventDefault()
    if (!auth.currentUser || phoneView.style.display === "block") return
    showView(node.dataset.view as ViewName)
  })
})


/* === HOVEDPROGRAM / KJØREKODE === */
setupDogForm(loadMyDogs)
setupPlanForm(refreshTrips, () => myDogs)
heroAddTripBtn.addEventListener("click", async () => {
  showView("trips")
  const user = getCurrentUser()
  if (!user) return
  // Fresh dog list, so a dog added a moment ago shows up as a checkbox
  const dogs = await listMyDogs(user.uid).catch(() => myDogs)
  if (getCurrentUser()?.uid !== user.uid) return // logged out while loading
  myDogs = dogs
  openNewPlanForm(myDogs)
})

// Shown on the login page after we had to log someone out
let signOutReason = ""

async function handleSignedIn(user: User): Promise<void> {
  let profile: UserProfile | null
  try {
    profile = await getMyProfile(user.uid)
  } catch {
    if (auth.currentUser?.uid !== user.uid) return // already logged out, no message needed
    signOutReason = "Klarte ikke å hente profilen din. Prøv å logge inn igjen."
    await signOutUser().catch(() => {})
    return
  }
  // Never fall back to the email: the name is shown to other members
  const name = shortName(profile?.firstName ?? "", profile?.lastName ?? "") || "Medlem"
  const phone = profile?.phone ?? null
  setCurrentUser({ uid: user.uid, name, phone })
  if (!phone) {
    showPhoneView()
  } else {
    showView("trips")
  }
}

// Firebase calls this every time a user logs in or out
onAuthStateChanged(auth, (user) => {
  if (!user) {
    setCurrentUser(null)
    clearEverything()
    setMode("sign-in")
    authError.textContent = signOutReason
    signOutReason = ""
    showLoggedOut()
    return
  }
  if (registering) return // submitAuthForm handles it when the profile is saved
  handleSignedIn(user)
})
