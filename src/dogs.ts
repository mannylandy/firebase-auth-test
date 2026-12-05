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

  // Photo: shrunk to a small JPEG as soon as it is picked, so the preview always works
  let photo: string | null = existing?.photo ?? null
  let photoWork: Promise<void> = Promise.resolve()

  const preview = make("div", "dog-form-preview")
  const removePhotoBtn = make("button", "btn btn-secondary btn-small", "Fjern bilde")
  removePhotoBtn.type = "button"
  const error = make("p", "form-error")
  error.setAttribute("role", "alert")

  function showPreview(): void {
    preview.replaceChildren()
    if (photo) {
      const img = make("img", "dog-photo")
      img.src = photo
      img.alt = "Forhåndsvisning"
      preview.append(img)
    }
    removePhotoBtn.style.display = photo ? "inline-block" : "none"
  }

  // Used by the file buttons, drag and drop, and paste
  function usePhotoFile(file: File): void {
    error.textContent = ""
    const problem = checkImageFile(file)
    if (problem) {
      error.textContent = problem
      return
    }
    dropZone.classList.add("busy")
    photoWork = resizeImage(file)
      .then((dataUrl) => {
        photo = dataUrl
        showPreview()
      })
      .catch((err) => {
        error.textContent = err instanceof Error ? err.message : "Klarte ikke å lese bildet"
      })
      .finally(() => dropZone.classList.remove("busy"))
  }

  // Two hidden file inputs: one opens the camera (phones), one opens files/gallery
  function photoInput(id: string, camera: boolean): HTMLInputElement {
    const input = make("input")
    input.id = id
    input.type = "file"
    input.accept = "image/*"
    input.className = "visually-hidden"
    if (camera) input.setAttribute("capture", "environment")
    input.addEventListener("change", () => {
      const file = input.files?.[0]
      if (file) usePhotoFile(file)
      input.value = ""
    })
    return input
  }
  const cameraInput = photoInput("dog-camera-input", true)
  const fileInput = photoInput("dog-photo-input", false)

  const cameraBtn = make("label", "btn btn-secondary btn-small photo-camera-btn", "📷 Ta bilde")
  cameraBtn.htmlFor = cameraInput.id
  const fileBtn = make("label", "btn btn-secondary btn-small", "🖼️ Velg bilde")
  fileBtn.htmlFor = fileInput.id

  const dropZone = make("div", "photo-drop")
  const dropButtons = make("div", "photo-drop-buttons")
  dropButtons.append(cameraBtn, fileBtn)
  dropZone.append(
    dropButtons,
    make("p", "muted photo-drop-hint", "…eller dra et bilde hit, eller lim inn med ⌘V / Ctrl+V"),
    cameraInput,
    fileInput,
  )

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

  // Paste works while this form is on screen
  function onPaste(event: ClipboardEvent): void {
    if (!form.isConnected) {
      document.removeEventListener("paste", onPaste)
      return
    }
    if (!form.offsetParent) return // form is hidden
    const file = [...(event.clipboardData?.files ?? [])].find((f) => !f.type || f.type.startsWith("image/"))
    if (!file) return
    event.preventDefault()
    usePhotoFile(file)
  }
  document.addEventListener("paste", onPaste)

  removePhotoBtn.addEventListener("click", () => {
    photo = null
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

    await photoWork // wait if a photo is still being shrunk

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
    make("label", "", "Bilde (valgfritt)"),
    dropZone,
    preview,
    removePhotoBtn,
    error,
    buttons,
  )
  showPreview()
  container.replaceChildren(form)
}
