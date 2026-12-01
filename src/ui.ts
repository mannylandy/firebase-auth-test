/* === SMÅ HJELPERE FOR SIDEN === */

// Runs an action once. Extra clicks while it is saving are ignored,
// so a double click does not create two dogs or two trips.
export async function runOnce(button: HTMLElement, action: () => Promise<void>): Promise<void> {
  if (button.dataset.busy === "true") return
  button.dataset.busy = "true"
  try {
    await action()
  } finally {
    button.dataset.busy = "false"
  }
}

// Gets an element by id, and fails loudly if the HTML is missing it
export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw new Error(`Missing element #${id}`)
  return found as T
}

// Creates an element with a class and optional text
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

// Error code from Firebase errors, or "" for other errors
export function errorCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err ? String(err.code) : ""
}
