/* === HVEM ER LOGGET INN === */
// Kept in its own file so every part of the app can read it
// without importing main.ts (that would be a circular import).

export interface CurrentUser {
  uid: string
  name: string // "Ola N."
  phone: string | null
}

let currentUser: CurrentUser | null = null

export function getCurrentUser(): CurrentUser | null {
  return currentUser
}

// Only main.ts calls this
export function setCurrentUser(user: CurrentUser | null): void {
  currentUser = user
}
