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
import { checkImageFile, resizeImage, ALLOWED_IMAGE_TYPES } from "./image.ts"
import { getCurrentUser } from "./session.ts"
import { make, runOnce } from "./ui.ts"
import { validateDog } from "./validation.ts"
import type { Dog, DogInput, Sex } from "./types.ts"

const dogsRef = collection(db, "dogs")

/* == LESE OG SKRIVE == */
function toDog(snap: QueryDocumentSnapshot): Dog {
  const d = snap.data()
  return {
    id: snap.id,
    name: d.name,
    breed: d.breed,
    ageYears: d.ageYears,
    sex: d.sex,
    ownerUid: d.ownerUid,
    ownerName: d.ownerName,
    photo: d.photo ?? null,
  }
}

// Newest dogs first
export async function listDogs(max?: number): Promise<Dog[]> {
  const q = max
    ? query(dogsRef, orderBy("createdAt", "desc"), limit(max))
    : query(dogsRef, orderBy("createdAt", "desc"))
  const snap = await getDocs(q)
  return snap.docs.map(toDog)
}

// Sorted by name here in the browser, so Firestore needs no extra index
export async function listMyDogs(uid: string): Promise<Dog[]> {
  const snap = await getDocs(query(dogsRef, where("ownerUid", "==", uid)))
  return snap.docs.map(toDog).sort((a, b) => a.name.localeCompare(b.name, "nb"))
}

export async function addDog(owner: { uid: string; name: string }, input: DogInput, photo: string | null): Promise<void> {
  await addDoc(dogsRef, {
    ...cleanInput(input),
    photo,
    ownerUid: owner.uid,
    ownerName: owner.name,
    createdAt: serverTimestamp(),
  })
}

export async function updateDog(id: string, input: DogInput, photo: string | null): Promise<void> {
  await updateDoc(doc(db, "dogs", id), { ...cleanInput(input), photo })
}

export async function deleteDog(id: string): Promise<void> {
  await deleteDoc(doc(db, "dogs", id))
}

function cleanInput(input: DogInput): DogInput {
  return { name: input.name.trim(), breed: input.breed.trim(), ageYears: input.ageYears, sex: input.sex }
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
function field(labelText: string, input: HTMLElement): HTMLElement {
  const wrap = make("div")
  const label = make("label", "", labelText)
  if (input.id) label.htmlFor = input.id
  wrap.append(label, input)
  return wrap
}

function sexRadio(value: Sex, text: string, checked: boolean): HTMLElement {
  const label = make("label", "radio")
  const input = make("input")
  input.type = "radio"
  input.name = "dog-sex"
  input.value = value
  input.checked = checked
  label.append(input, ` ${text}`)
  return label
}

export function renderDogForm(container: HTMLElement, existing: Dog | null, onSaved: () => void): void {
  const form = make("form", "card dog-form")
  form.noValidate = true
  form.append(make("h3", "", existing ? `Endre ${existing.name}` : "Legg til hund"))

  const nameInput = make("input")
  nameInput.id = "dog-name-input"
  nameInput.maxLength = 50
  nameInput.value = existing?.name ?? ""

  const breedInput = make("input")
  breedInput.id = "dog-breed-input"
  breedInput.maxLength = 50
  breedInput.value = existing?.breed ?? ""

  const ageInput = make("input")
  ageInput.id = "dog-age-input"
  ageInput.type = "number"
  ageInput.min = "0"
  ageInput.max = "30"
  ageInput.step = "1"
  ageInput.value = existing ? String(existing.ageYears) : ""

  const sexGroup = make("div", "radio-group")
  sexGroup.append(
    sexRadio("female", "Tispe", existing?.sex !== "male"),
    sexRadio("male", "Hannhund", existing?.sex === "male"),
  )

  // Photo: the saved one (if any), or a new file that is shrunk when saving
  let currentPhoto: string | null = existing?.photo ?? null
  let newFile: File | null = null

  const fileInput = make("input")
  fileInput.id = "dog-photo-input"
  fileInput.type = "file"
  fileInput.accept = ALLOWED_IMAGE_TYPES.join(",")

  const preview = make("div", "dog-form-preview")
  const removePhotoBtn = make("button", "btn btn-secondary btn-small", "Fjern bilde")
  removePhotoBtn.type = "button"
  const error = make("p", "form-error")
  error.setAttribute("role", "alert")

  function showPreview(): void {
    preview.replaceChildren()
    const src = newFile ? URL.createObjectURL(newFile) : currentPhoto
    if (src) {
      const img = make("img", "dog-photo")
      img.src = src
      img.alt = "Forhåndsvisning"
      preview.append(img)
    }
    removePhotoBtn.style.display = src ? "inline-block" : "none"
  }

  fileInput.addEventListener("change", () => {
    error.textContent = ""
    const file = fileInput.files?.[0]
    if (!file) return
    const problem = checkImageFile(file)
    if (problem) {
      error.textContent = problem
      fileInput.value = ""
      return
    }
    newFile = file
    showPreview()
  })

  removePhotoBtn.addEventListener("click", () => {
    newFile = null
    currentPhoto = null
    fileInput.value = ""
    showPreview()
  })

  const saveBtn = make("button", "btn btn-primary", "Lagre")
  saveBtn.type = "submit"
  const buttons = make("div", "dog-form-buttons")
  buttons.append(saveBtn)
  if (existing) {
    const cancelBtn = make("button", "btn btn-secondary", "Avbryt")
    cancelBtn.type = "button"
    cancelBtn.addEventListener("click", () => renderDogForm(container, null, onSaved))
    buttons.append(cancelBtn)
  }

  async function save(): Promise<void> {
    error.textContent = ""
    const user = getCurrentUser()
    if (!user) return
    const sex = form.querySelector<HTMLInputElement>('input[name="dog-sex"]:checked')?.value as Sex
    const input: DogInput = {
      name: nameInput.value,
      breed: breedInput.value,
      ageYears: ageInput.value === "" ? NaN : Number(ageInput.value),
      sex,
    }
    const problem = validateDog(input)
    if (problem) {
      error.textContent = problem
      return
    }

    let photo = currentPhoto
    if (newFile) {
      try {
        photo = await resizeImage(newFile)
      } catch (err) {
        // Keep the rest of the form so nothing has to be typed again
        error.textContent = err instanceof Error ? err.message : "Klarte ikke å lese bildet"
        return
      }
    }

    try {
      if (existing) await updateDog(existing.id, input, photo)
      else await addDog(user, input, photo)
    } catch {
      error.textContent = "Noe gikk galt. Prøv igjen."
      return
    }
    renderDogForm(container, null, onSaved)
    onSaved()
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault()
    runOnce(saveBtn, save)
  })

  form.append(
    field("Navn", nameInput),
    field("Rase", breedInput),
    field("Alder (år)", ageInput),
    make("label", "", "Kjønn"),
    sexGroup,
    field("Bilde (valgfritt)", fileInput),
    preview,
    removePhotoBtn,
    error,
    buttons,
  )
  showPreview()
  container.replaceChildren(form)
}
