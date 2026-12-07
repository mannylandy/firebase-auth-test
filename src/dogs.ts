/* === HUNDER === */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from "firebase/firestore/lite"
import { db } from "./firebase.ts"
import { checkImageFile, resizeImage } from "./image.ts"
import { getCurrentUser } from "./session.ts"
import { el, make, runOnce } from "./ui.ts"
import { validateDog } from "./validation.ts"
import type { Dog, DogInput, Sex } from "./types.ts"

const dogsRef = collection(db, "dogs")

/* == LESE OG SKRIVE == */
function toDog(snap: QueryDocumentSnapshot): Dog {
  return { id: snap.id, ...snap.data() } as Dog
}

// Newest dogs first
export async function listDogs(max?: number): Promise<Dog[]> {
  const snap = await getDocs(query(dogsRef, orderBy("createdAt", "desc"), ...(max ? [limit(max)] : [])))
  return snap.docs.map(toDog)
}

// Sorted by name here in the browser, so Firestore needs no extra index
export async function listMyDogs(uid: string): Promise<Dog[]> {
  const snap = await getDocs(query(dogsRef, where("ownerUid", "==", uid)))
  return snap.docs.map(toDog).sort((a, b) => a.name.localeCompare(b.name, "nb"))
}

export async function addDog(owner: { uid: string; name: string }, input: DogInput, photo: string | null): Promise<void> {
  await addDoc(dogsRef, {
    ...input,
    photo,
    ownerUid: owner.uid,
    ownerName: owner.name,
    createdAt: serverTimestamp(),
  })
}

export async function updateDog(id: string, input: DogInput, photo: string | null): Promise<void> {
  await updateDoc(doc(db, "dogs", id), { ...input, photo })
}

export async function deleteDog(id: string): Promise<void> {
  await deleteDoc(doc(db, "dogs", id))
}

/* == HUNDEKORT == */
function ageText(years: number): string {
  return years === 0 ? "Under 1 år" : `${years} år`
}

export function renderDogCard(
  dog: Dog,
  isMine: boolean,
  onEdit: (d: Dog) => void,
  onDelete: (d: Dog) => void,
): HTMLElement {
  const card = make("article", "dog-card")

  if (dog.photo) {
    const img = make("img", "dog-photo")
    img.src = dog.photo
    img.alt = dog.name
    card.append(img)
  } else {
    const placeholder = make("div", "dog-photo dog-photo-empty", "🐶")
    placeholder.setAttribute("aria-hidden", "true")
    card.append(placeholder)
  }

  const body = make("div", "dog-body")
  body.append(
    make("h3", "", `${dog.name} ${dog.sex === "female" ? "♀" : "♂"}`),
    make("p", "muted", `${dog.breed} · ${ageText(dog.ageYears)}`),
    make("p", "muted dog-owner", `Eier: ${dog.ownerName}`),
  )

  if (isMine) {
    const actions = make("div", "dog-actions")
    const editBtn = make("button", "btn btn-secondary btn-small", "Endre")
    const deleteBtn = make("button", "btn btn-danger btn-small", "Slett")
    editBtn.type = "button"
    deleteBtn.type = "button"
    editBtn.addEventListener("click", () => onEdit(dog))
    deleteBtn.addEventListener("click", () => onDelete(dog))
    actions.append(editBtn, deleteBtn)
    body.append(actions)
  }

  card.append(body)
  return card
}

/* == SKJEMA FOR NY HUND / ENDRE HUND == */
// The form is in index.html. These functions fill it in and save it.
const form = el<HTMLFormElement>("dog-form")
const formBox = el<HTMLDetailsElement>("dog-form-box")
const title = el("dog-form-title")
const nameInput = el<HTMLInputElement>("dog-name-input")
const breedInput = el<HTMLInputElement>("dog-breed-input")
const ageInput = el<HTMLInputElement>("dog-age-input")
const photoInput = el<HTMLInputElement>("dog-photo-input")
const dropZone = el("photo-drop")
const preview = el<HTMLImageElement>("dog-photo-preview")
const removePhotoBtn = el<HTMLButtonElement>("remove-photo-btn")
const error = el("dog-error")
const saveBtn = el<HTMLButtonElement>("dog-save-btn")
const cancelBtn = el<HTMLButtonElement>("dog-cancel-btn")

let editing: Dog | null = null
let photo: string | null = null // always a small JPEG, made as soon as a photo is picked
let photoWork: Promise<void> = Promise.resolve()
let photoTurn = 0 // bumped on every new photo or form reset; old resizes are ignored

function showPreview(): void {
  preview.hidden = !photo
  removePhotoBtn.hidden = !photo
  if (photo) preview.src = photo
}

// Empty form for a new dog, or filled in to edit one
export function fillDogForm(dog: Dog | null): void {
  photoTurn++
  dropZone.classList.remove("busy")
  editing = dog
  form.reset()
  title.textContent = dog ? `Endre ${dog.name}` : "+ Legg til hund"
  formBox.open = !!dog // closed until you click it, open when editing
  if (dog) {
    nameInput.value = dog.name
    breedInput.value = dog.breed
    ageInput.value = String(dog.ageYears)
    form.querySelector<HTMLInputElement>(`input[name="dog-sex"][value="${dog.sex}"]`)!.checked = true
  }
  photo = dog?.photo ?? null
  showPreview()
  error.textContent = ""
  cancelBtn.hidden = !dog
}

function usePhotoFile(file: File): void {
  error.textContent = ""
  const problem = checkImageFile(file)
  if (problem) {
    error.textContent = problem
    return
  }
  const turn = ++photoTurn
  dropZone.classList.add("busy")
  photoWork = resizeImage(file)
    .then((dataUrl) => {
      if (turn !== photoTurn) return // a newer photo, cancel or logout came first
      photo = dataUrl
      showPreview()
    })
    .catch((err) => {
      if (turn !== photoTurn) return
      error.textContent = err instanceof Error ? err.message : "Klarte ikke å lese bildet"
    })
    .finally(() => {
      if (turn === photoTurn) dropZone.classList.remove("busy")
    })
}

// Call once. onSaved runs after a dog is saved.
export function setupDogForm(onSaved: () => void): void {
  photoInput.addEventListener("change", () => {
    const file = photoInput.files?.[0]
    if (file) usePhotoFile(file)
    photoInput.value = ""
  })

  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault()
    dropZone.classList.add("over")
  })
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("over"))
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault()
    dropZone.classList.remove("over")
    const file = event.dataTransfer?.files[0]
    if (file) usePhotoFile(file)
  })

  removePhotoBtn.addEventListener("click", () => {
    photoTurn++
    dropZone.classList.remove("busy")
    photo = null
    showPreview()
  })
  cancelBtn.addEventListener("click", () => fillDogForm(null))

  async function save(): Promise<void> {
    error.textContent = ""
    const user = getCurrentUser()
    if (!user) return
    const input: DogInput = {
      name: nameInput.value.trim(),
      breed: breedInput.value.trim(),
      ageYears: ageInput.value === "" ? NaN : Number(ageInput.value),
      sex: form.querySelector<HTMLInputElement>('input[name="dog-sex"]:checked')!.value as Sex,
    }
    const problem = validateDog(input)
    if (problem) {
      error.textContent = problem
      return
    }

    await photoWork // wait if a photo is still being shrunk

    try {
      if (editing) await updateDog(editing.id, input, photo)
      else await addDog(user, input, photo)
    } catch {
      error.textContent = "Noe gikk galt. Prøv igjen."
      return
    }
    fillDogForm(null)
    onSaved()
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault()
    runOnce(saveBtn, save)
  })
}
