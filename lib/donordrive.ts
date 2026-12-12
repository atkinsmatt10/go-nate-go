import { z } from "zod"
import { readBoundedText } from "@/lib/request-security"

const donorDriveTeamSchema = z.object({
  fundraisingGoal: z.number().positive().max(Number.MAX_SAFE_INTEGER),
  numDonations: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  sumDonations: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
  name: z.string().max(256).optional(),
})

// The alias resolves to team 16431 and survives annual event ID changes.
const DONOR_DRIVE_TEAM_URL = "https://chop.donordrive.com/api/1.6/teams/nate-the-great"
const MAX_TEAM_BYTES = 256 * 1024
export const DONATION_CACHE_CONTROL = "s-maxage=15, stale-while-revalidate=60"
export const DONATION_STALE_AFTER_MS = 75_000

export async function fetchDonationSnapshot() {
  const response = await fetch(DONOR_DRIVE_TEAM_URL, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  })
  if (response.status !== 200) {
    await response.body?.cancel()
    throw new Error(`DonorDrive returned ${response.status}`)
  }

  // Revalidation errors may be logged by Next. Keep upstream content out of them.
  let payload: unknown
  try {
    payload = JSON.parse(await readBoundedText(response, MAX_TEAM_BYTES))
  } catch {
    throw new Error("Invalid DonorDrive response")
  }
  const parsed = donorDriveTeamSchema.safeParse(Array.isArray(payload) ? payload[0] : payload)
  if (!parsed.success) throw new Error("Invalid DonorDrive team data")
  const team = parsed.data
  const etag = response.headers.get("etag")
  return {
    total: team.sumDonations,
    goal: team.fundraisingGoal,
    numDonations: team.numDonations,
    teamName: team.name ?? "Team Nate the Great",
    lastUpdated: new Date().toISOString(),
    etag: etag && etag.length <= 512 ? etag : null,
  }
}

export function matchesDonationEtag(ifNoneMatch: string | null, etag: string | null): boolean {
  if (!ifNoneMatch || !etag) return false
  const normalize = (value: string) => value.trim().replace(/^W\//, "")
  return ifNoneMatch.split(",").some((value) => value.trim() === "*" || normalize(value) === normalize(etag))
}
