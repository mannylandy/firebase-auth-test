/* === INNLOGGING OG PROFIL === */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth"
import { doc, getDoc, setDoc } from "firebase/firestore/lite"
import { auth, db } from "./firebase.ts"
import { normalizePhone } from "./validation.ts"
import type { UserProfile } from "./types.ts"

// Creates the login and saves the profile in users/{uid}
export async function registerUser(input: {
  firstName: string
  lastName: string
  phone: string
  email: string
  password: string
}): Promise<void> {
  const result = await createUserWithEmailAndPassword(auth, input.email, input.password)
  await setDoc(doc(db, "users", result.user.uid), {
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email,
    phone: normalizePhone(input.phone),
  })
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password)
}

export async function signOutUser(): Promise<void> {
  await signOut(auth)
}

export async function getMyProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, "users", uid))
  return snap.exists() ? (snap.data() as UserProfile) : null
}

// For older users who registered before we asked for a phone number
export async function savePhone(uid: string, phone: string): Promise<void> {
  await setDoc(doc(db, "users", uid), { phone: normalizePhone(phone) }, { merge: true })
}
