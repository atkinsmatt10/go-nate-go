import { readdirSync, readFileSync } from "node:fs"
import { basename, extname, join } from "node:path"
import { expect, test } from "@playwright/test"

// Standard EXIF GPSInfo pointer (tag 0x8825, LONG, count 1) in either byte
// order, plus uncompressed XMP field names. Never print metadata values.
const privatePhotoTags = [
  Buffer.from("8825000400000001", "hex"),
  Buffer.from("2588040001000000", "hex"),
  Buffer.from("GPSLatitude"),
  Buffer.from("GPSLongitude"),
  Buffer.from(":PersonInImage"),
]

test("public assets omit Finder data, photo location tags and the retired event location", () => {
  for (const file of readdirSync("public", { recursive: true, encoding: "utf8" })) {
    expect(basename(file)).not.toBe(".DS_Store")
    if (![".png", ".jpg", ".jpeg", ".webp", ".avif"].includes(extname(file).toLowerCase())) continue
    const bytes = readFileSync(join("public", file))
    expect(privatePhotoTags.some((tag) => bytes.includes(tag)), `Remove private metadata from ${file}`).toBe(false)
  }

  const calendar = readFileSync("public/nate-first-birthday.ics", "utf8")
  const fields = calendar.split("\n").map((line) => line.split(/[:;]/, 1)[0].toUpperCase())
  expect(fields.includes("LOCATION")).toBe(false)
})
