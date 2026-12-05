/* === BILDER === */
// Photos are made small in the browser and saved as text in Firestore,
// so we never need Firebase Storage (which costs money).

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"]
const MAX_SIDE = 400
const MAX_LENGTH = 400000
const MAX_FILE_BYTES = 15 * 1024 * 1024 // bigger files could freeze the browser

// Returns an error message, or null if the file is OK
export function checkImageFile(file: { type: string; size?: number }): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return "Velg et jpg-, png- eller webp-bilde"
  if ((file.size ?? 0) > MAX_FILE_BYTES) return "Bildet er for stort (maks 15 MB)"
  return null
}

// Shrinks the image so the longest side is 400px, and returns it as a JPEG data URL
export async function resizeImage(file: File): Promise<string> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error("Klarte ikke å lese bildet")
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Klarte ikke å lese bildet")
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const dataUrl = canvas.toDataURL("image/jpeg", 0.7)
  if (dataUrl.length >= MAX_LENGTH) throw new Error("Bildet er for stort. Prøv et annet bilde.")
  return dataUrl
}
