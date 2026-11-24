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
import { getFirestore, collection, doc, setDoc, getDocs } from 'firebase/firestore/lite'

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
const errorMessage = document.querySelector<HTMLParagraphElement>("#error-message")
const userEmail = document.querySelector<HTMLParagraphElement>("#user-email")
const userList = document.querySelector<HTMLUListElement>("#user-list")
const firstNameInput = document.querySelector<HTMLInputElement>("#first-name-input")
const lastNameInput = document.querySelector<HTMLInputElement>("#last-name-input")
const saveNameBtn = document.querySelector<HTMLButtonElement>("#save-name-btn")

/* == UI - HENDELSESLYTTERE == */
signInBtn?.addEventListener("click", authSignInWithEmail)
registerBtn?.addEventListener("click", authRegisterWithEmail)
signOutBtn?.addEventListener("click", authSignOut)
saveNameBtn?.addEventListener("click", saveName)



/* === HOVEDPROGRAM / KJØREKODE === */
// Firebase calls this every time a user logs in or out
onAuthStateChanged(auth, (user) => {
  if (user) {
    if (userEmail) userEmail.textContent = `Innlogget som ${user.email}`
    showUsers()
  }
  loggedInView!.style.display = user ? "flex" : "none"
  loggedOutView!.style.display = user ? "none" : "flex"
})



/* === FUNKSJONER === */

/* == AUTENTISERINGSFUNKSJONER == */
async function authSignInWithEmail() {
  try {
    await signInWithEmailAndPassword(auth, emailInput!.value, passwordInput!.value)
  } catch (error) {
    showError(error)
  }
}

async function authRegisterWithEmail() {
  try {
    const result = await createUserWithEmailAndPassword(auth, emailInput!.value, passwordInput!.value)
    await saveUserToDatabase(result.user.uid, result.user.email)
  } catch (error) {
    showError(error)
  }
}

async function authSignOut() {
  try {
    await signOut(auth)
  } catch (error) {
    showError(error)
  }
}


/* == HJELPEFUNKSJONER == */
function showError(error: unknown) {
  console.error(error)
  if (errorMessage) {
    errorMessage.textContent = error instanceof Error ? error.message : String(error)
  }
}


/* == DATABASE-FUNKSJONER == */
// Reads all documents in "users" and shows name + email in the list
async function showUsers() {
  if (!userList) return
  try {
    const snapshot = await getDocs(collection(db, "users"))
    userList.replaceChildren()
    snapshot.forEach((userDoc) => {
      const data = userDoc.data()
      const li = document.createElement("li")
      li.textContent = `${data.firstName ?? ""} ${data.lastName ?? ""} (${data.email ?? "ingen e-post"})`
      userList.append(li)
    })
  } catch (error) {
    showError(error)
  }
}

// One document per user, named after the user's uid from Auth
async function saveUserToDatabase(uid: string, email: string | null) {
  await setDoc(doc(db, "users", uid), { email: email })
}

// Adds first and last name to the logged-in user's document
async function saveName() {
  const user = auth.currentUser
  if (!user) return
  try {
    // merge: true keeps the fields that are already there (like email)
    await setDoc(doc(db, "users", user.uid), {
      email: user.email,
      firstName: firstNameInput!.value,
      lastName: lastNameInput!.value,
    }, { merge: true })
    showUsers()
  } catch (error) {
    showError(error)
  }
}
