/* === VALIDERING === */
// Checks user input. Returns a Norwegian error message, or null if all is fine.

import type { DogInput, PlanInput } from "./types.ts"
import { getActivity } from "./activities.ts"

/* == TELEFON == */
export function normalizePhone(phone: string): string {
  return phone.replace(/\s/g, "")
}

export function isValidPhone(phone: string): boolean {
  return /^[0-9]{8}$/.test(normalizePhone(phone))
}

/* == NAVN == */
// "Ola", "Nordmann" -> "Ola N."
export function shortName(firstName: string, lastName: string): string {
  const first = firstName.trim()
  const last = lastName.trim()
  return last ? `${first} ${last[0]}.` : first
}

/* == HUND == */
export function validateDog(input: DogInput): string | null {
  if (!input.name.trim()) return "Skriv inn navnet på hunden"
  if (!input.breed.trim()) return "Skriv inn rasen"
  if (!Number.isInteger(input.ageYears) || input.ageYears < 0 || input.ageYears > 30) {
    return "Alder må være et helt tall fra 0 til 30"
  }
  return null
}

/* == TUR == */
export function validatePlan(input: PlanInput, now: Date): string | null {
  if (!getActivity(input.activityId)) return "Velg et sted"
  if (isNaN(input.startAt.getTime())) return "Velg dato og klokkeslett"
  if (input.startAt < now) return "Turen kan ikke være tilbake i tid"
  if (input.note.length > 200) return "Notatet kan være maks 200 tegn"
  return null
}

/* == INNLOGGING == */
// Turns Firebase error codes into messages people understand
export function authErrorMessage(code: string): string {
  switch (code) {
    case "auth/invalid-credential":
      return "Feil e-post eller passord"
    case "auth/email-already-in-use":
      return "E-posten er allerede i bruk"
    case "auth/weak-password":
      return "Passordet må ha minst 6 tegn"
    case "auth/invalid-email":
      return "Ugyldig e-postadresse"
    default:
      return "Noe gikk galt. Prøv igjen."
  }
}
