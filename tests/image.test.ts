import { test } from "node:test"
import assert from "node:assert/strict"
import { checkImageFile } from "../src/image.ts"

test("rejects files that are not images", () => {
  const message = "Velg et bilde"
  assert.equal(checkImageFile({ type: "application/pdf" }), message)
  assert.equal(checkImageFile({ type: "video/mp4" }), message)
  assert.equal(checkImageFile({ type: "text/plain" }), message)
})

test("accepts every image type, the browser decides if it can read it", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif", "image/avif"]) {
    assert.equal(checkImageFile({ type }), null, type)
  }
})

// Some browsers give iPhone HEIC photos an empty type
test("accepts files with an unknown type", () => {
  assert.equal(checkImageFile({ type: "" }), null)
})

test("rejects files over 15 MB", () => {
  const MB = 1024 * 1024
  assert.equal(checkImageFile({ type: "image/jpeg", size: 15 * MB + 1 }), "Bildet er for stort (maks 15 MB)")
  assert.equal(checkImageFile({ type: "image/jpeg", size: 15 * MB }), null)
})
