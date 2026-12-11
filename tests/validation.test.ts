import { test } from "node:test"
import assert from "node:assert/strict"
import {
  isValidPhone,
  normalizePhone,
  shortName,
  validateDog,
  validatePlan,
  authErrorMessage,
} from "../src/validation.ts"
import type { DogInput, PlanInput } from "../src/types.ts"

test("isValidPhone accepts exactly 8 digits, spaces allowed", () => {
  assert.equal(isValidPhone("12345678"), true)
  assert.equal(isValidPhone("123 45 678"), true)
  assert.equal(isValidPhone("1234567"), false)
  assert.equal(isValidPhone("123456789"), false)
  assert.equal(isValidPhone("1234567a"), false)
  assert.equal(isValidPhone(""), false)
})

test("normalizePhone removes spaces", () => {
  assert.equal(normalizePhone("123 45 678"), "12345678")
})

test("shortName gives first name and last initial", () => {
  assert.equal(shortName("Ola", "Nordmann"), "Ola N.")
  assert.equal(shortName(" Kari ", ""), "Kari")
})

const goodDog: DogInput = { name: "Bella", breed: "Beagle", ageYears: 3, sex: "female" }

test("validateDog accepts a valid dog", () => {
  assert.equal(validateDog(goodDog), null)
})

test("validateDog rejects missing name and breed", () => {
  assert.equal(validateDog({ ...goodDog, name: "  " }), "Skriv inn navnet på hunden")
  assert.equal(validateDog({ ...goodDog, breed: "" }), "Skriv inn rasen")
})

test("validateDog rejects ages outside 0-30 or non-integers", () => {
  const msg = "Alder må være et helt tall fra 0 til 30"
  assert.equal(validateDog({ ...goodDog, ageYears: 31 }), msg)
  assert.equal(validateDog({ ...goodDog, ageYears: -1 }), msg)
  assert.equal(validateDog({ ...goodDog, ageYears: 2.5 }), msg)
})

const now = new Date("2026-12-01T10:00:00")
const goodPlan: PlanInput = {
  activityId: "ladestien",
  startAt: new Date("2026-12-02T12:00:00"),
  dogNames: ["Bella"],
  note: "",
}

test("validatePlan accepts a valid plan", () => {
  assert.equal(validatePlan(goodPlan, now), null)
})

test("validatePlan rejects bad input", () => {
  assert.equal(validatePlan({ ...goodPlan, activityId: "mars" }, now), "Velg et sted")
  assert.equal(validatePlan({ ...goodPlan, startAt: new Date("x") }, now), "Velg dato og klokkeslett")
  assert.equal(
    validatePlan({ ...goodPlan, startAt: new Date("2026-12-01T09:00:00") }, now),
    "Turen kan ikke være tilbake i tid",
  )
  assert.equal(validatePlan({ ...goodPlan, note: "a".repeat(201) }, now), "Notatet kan være maks 200 tegn")
})

test("authErrorMessage maps Firebase codes to Norwegian", () => {
  assert.equal(authErrorMessage("auth/invalid-credential"), "Feil e-post eller passord")
  assert.equal(authErrorMessage("auth/email-already-in-use"), "E-posten er allerede i bruk")
  assert.equal(authErrorMessage("auth/weak-password"), "Passordet må ha minst 6 tegn")
  assert.equal(authErrorMessage("auth/invalid-email"), "Ugyldig e-postadresse")
  assert.equal(authErrorMessage("something/else"), "Noe gikk galt. Prøv igjen.")
})
