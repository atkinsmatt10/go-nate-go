import { unstable_cache } from "next/cache"
import { connection, NextResponse } from "next/server"
import { fetchBirthdayPhotos } from "./photos"

const birthdayPhotoFolderId = "1enjlhs6FEcfN5HEEDxb-kqGk35N1E5Cc"

// Cache only normalized photos. Caching the fetch itself would also buffer raw Drive HTML.
const getBirthdayPhotos = unstable_cache(fetchBirthdayPhotos, ["birthday-gallery-v1"], { revalidate: 300 })

export async function GET() {
  await connection()
  try {
    const photos = await getBirthdayPhotos(birthdayPhotoFolderId)
    return NextResponse.json({ photos }, { headers: { "Cache-Control": "s-maxage=300, stale-while-revalidate=900" } })
  } catch {
    console.error("Birthday photo folder unavailable.")
    return NextResponse.json({ photos: [] }, { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}
