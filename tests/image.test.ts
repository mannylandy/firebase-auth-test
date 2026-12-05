import { test } from "node:test"
import assert from "node:assert/strict"
import { checkImageFile } from "../src/image.ts"

test("rejects non-image file types", () => {
  const message = "Velg et jpg-, png- eller webp-bilde"
  assert.equal(checkImageFile({ type: "image/heic" }), message)
  assert.equal(checkImageFile({ type: "application/pdf" }), message)
  assert.equal(checkImageFile({ type: "image/jpeg" }), null)
  assert.equal(checkImageFile({ type: "image/png" }), null)
  assert.equal(checkImageFile({ type: "image/webp" }), null)
})

test("rejects files over 15 MB", () => {
  const MB = 1024 * 1024
  assert.equal(checkImageFile({ type: "image/jpeg", size: 15 * MB + 1 }), "Bildet er for stort (maks 15 MB)")
  assert.equal(checkImageFile({ type: "image/jpeg", size: 15 * MB }), null)
})
