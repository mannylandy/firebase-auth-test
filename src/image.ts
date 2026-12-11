/* === BILDER === */
// Photos are made small in the browser and saved as text in Firestore,
// so we never need Firebase Storage (which costs money).
// Any image the browser can open is OK. It is always saved as a small JPEG.

const MAX_SIDE = 400
const MAX_LENGTH = 400000
const MAX_FILE_BYTES = 15 * 1024 * 1024 // bigger files could freeze the browser
const READ_ERROR = "Klarte ikke å lese bildet. Prøv et jpg- eller png-bilde."

// Returns an error message, or null if the file is OK.
// An empty type is allowed: some browsers give iPhone photos no type.
export function checkImageFile(file: { type: string; size?: number }): string | null {
  if (file.type && !file.type.startsWith("image/")) return "Velg et bilde"
  if ((file.size ?? 0) > MAX_FILE_BYTES) return "Bildet er for stort (maks 15 MB)"
  return null
}

// Opens the image. Tries the fast way first, then the way Safari uses for iPhone (HEIC) photos.
async function openImage(file: File): Promise<{ image: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bitmap = await createImageBitmap(file)
    return { image: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() }
  } catch {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      URL.revokeObjectURL(url)
      throw new Error(READ_ERROR)
    }
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
  }
}

// Shrinks the image so the longest side is 400px, and returns it as a JPEG data URL
export async function resizeImage(file: File): Promise<string> {
  const opened = await openImage(file)
  if (!opened.width || !opened.height) {
    opened.done()
    throw new Error(READ_ERROR)
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(opened.width, opened.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(opened.width * scale))
  canvas.height = Math.max(1, Math.round(opened.height * scale))
  const context = canvas.getContext("2d")
  if (!context) {
    opened.done()
    throw new Error(READ_ERROR)
  }
  // White background, so see-through PNGs don't turn black as JPEG
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(opened.image, 0, 0, canvas.width, canvas.height)
  opened.done()

  const dataUrl = canvas.toDataURL("image/jpeg", 0.7)
  if (dataUrl.length >= MAX_LENGTH) throw new Error("Bildet er for stort. Prøv et annet bilde.")
  return dataUrl
}
