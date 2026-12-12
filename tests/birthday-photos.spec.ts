import { expect, test } from "@playwright/test"
import { fetchBirthdayPhotos } from "../app/api/birthday-photos/photos"

function entry(id: string, title?: string) {
  return `<div class="flip-entry" id="entry-${id}">${title ? `<div class="flip-entry-title">${title}</div>` : ""}</div>`
}

test("Drive gallery only shares unique image IDs with generated labels", async () => {
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async (url, options) => {
      expect(new URL(String(url)).origin).toBe("https://drive.google.com")
      expect(options?.signal).toBeInstanceOf(AbortSignal)
      expect(options?.cache).toBe("no-store")
      expect(options?.redirect).toBe("error")
      return new Response([
        entry("missing-title"),
        entry("file_1-A", "family name.jpg"),
        entry("file_1-A", "duplicate.png"),
        entry("file2", "Summer &amp; friends.WEBP"),
        entry("folder/photo", "bad-id.avif"),
        entry("notes", "meeting.pdf"),
      ].join(""))
    }
    expect(await fetchBirthdayPhotos("test-folder")).toEqual([
      { src: "https://lh3.googleusercontent.com/d/file_1-A=w1600", alt: "Nate’s birthday photo 1", caption: "Nate’s birthday photo 1" },
      { src: "https://lh3.googleusercontent.com/d/file2=w1600", alt: "Nate’s birthday photo 2", caption: "Nate’s birthday photo 2" },
    ])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("Drive gallery limits the number of photos and rejects incomplete or oversized responses", async () => {
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(Array.from({ length: 101 }, (_, i) => entry(`id${i}`, "photo.png")).join(""))
    expect(await fetchBirthdayPhotos("test-folder")).toHaveLength(100)

    for (const response of [
      new Response(entry("id", "photo.png"), { status: 206 }),
      new Response("x".repeat(2 * 1024 * 1024 + 1)),
    ]) {
      globalThis.fetch = async () => response
      await expect(fetchBirthdayPhotos("test-folder")).rejects.toThrow()
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})
