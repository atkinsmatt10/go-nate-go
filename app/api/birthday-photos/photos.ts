import { readBoundedText } from "@/lib/request-security"

const MAX_FOLDER_BYTES = 2 * 1024 * 1024
const MAX_PHOTOS = 100
const entryStart = '<div class="flip-entry" id="entry-'
const fileIdPattern = /^([A-Za-z0-9_-]{1,128})"/
const imageTitlePattern = /<div class="flip-entry-title">[^<]+\.(?:avif|gif|jpe?g|png|webp)\s*<\/div>/i

export async function fetchBirthdayPhotos(folderId: string) {
  const response = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#grid`, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
    headers: { "User-Agent": "Mozilla/5.0" },
  })
  if (response.status !== 200) {
    await response.body?.cancel()
    throw new Error(`Birthday photo folder returned ${response.status}`)
  }

  const html = await readBoundedText(response, MAX_FOLDER_BYTES)
  const fileIds = new Set<string>()
  // Match each title only inside its own entry, even if neighboring markup is incomplete.
  const entries = html.split(entryStart)
  for (const entry of entries.slice(1)) {
    const fileId = fileIdPattern.exec(entry)?.[1]
    if (!fileId || !imageTitlePattern.test(entry)) continue
    fileIds.add(fileId)
    if (fileIds.size === MAX_PHOTOS) break
  }

  // Drive filenames can contain personal details. Keep the existing gallery shape.
  return Array.from(fileIds, (fileId, index) => ({
    src: `https://lh3.googleusercontent.com/d/${fileId}=w1600`,
    alt: `Nate’s birthday photo ${index + 1}`,
    caption: `Nate’s birthday photo ${index + 1}`,
  }))
}
