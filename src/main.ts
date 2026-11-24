/* === IMPORT === */

import './style.css'
import { initializeApp } from "firebase/app"
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "firebase/auth"
import { getFirestore, doc, setDoc } from 'firebase/firestore/lite'

/* === FIREBASE-OPPSETT === */
// Keys come from .env (never put them directly in code)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const db = getFirestore(app);

/* === UI === */
/* == UI - DOM-ELEMENTER == */
const loggedOutView = document.querySelector<HTMLDivElement>("#logged-out-view")
const loggedInView = document.querySelector<HTMLDivElement>("#logged-in-view")

const emailInput = document.querySelector<HTMLInputElement>("#email-input")
const passwordInput = document.querySelector<HTMLInputElement>("#password-input")
const signInBtn = document.querySelector<HTMLButtonElement>("#sign-in-btn")
const registerBtn = document.querySelector<HTMLButtonElement>("#register-btn")
const signOutBtn = document.querySelector<HTMLButtonElement>("#sign-out-btn")
const firstNameInput = document.querySelector<HTMLInputElement>("#first-name-input")
const lastNameInput = document.querySelector<HTMLInputElement>("#last-name-input")

/* == UI - HENDELSESLYTTERE == */
signInBtn?.addEventListener("click", authSignInWithEmail)
registerBtn?.addEventListener("click", authRegisterWithEmail)
signOutBtn?.addEventListener("click", authSignOut)


/* === HOVEDPROGRAM / KJØREKODE === */
// Firebase calls this every time a user logs in or out
onAuthStateChanged(auth, (user) => {
  loggedInView!.style.display = user ? "flex" : "none"
  loggedOutView!.style.display = user ? "none" : "flex"
})



/* === FUNKSJONER === */

/* == AUTENTISERINGSFUNKSJONER == */
// Errors (wrong password etc.) show up in the browser console
async function authSignInWithEmail() {
  await signInWithEmailAndPassword(auth, emailInput!.value, passwordInput!.value)
}

async function authRegisterWithEmail() {
  const result = await createUserWithEmailAndPassword(auth, emailInput!.value, passwordInput!.value)
  await saveUserToDatabase(result.user.uid, result.user.email)
}

async function authSignOut() {
  await signOut(auth)
}


/* == DATABASE-FUNKSJONER == */
// One document per user, named after the user's uid from Auth
async function saveUserToDatabase(uid: string, email: string | null) {
  await setDoc(doc(db, "users", uid), {
    email: email,
    firstName: firstNameInput!.value,
    lastName: lastNameInput!.value,
  })
}
