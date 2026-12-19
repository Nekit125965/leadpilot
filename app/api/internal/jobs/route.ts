import { safeEqual } from "@/lib/server/auth"
import { env } from "@/lib/server/db"
import { apiError, json } from "@/lib/server/http"
import { processJobs } from "@/lib/server/jobs"

export const maxDuration = 35

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization")
    if (!authorization) return json({ message: "Piekļuve liegta." }, 401)
    const secret = env("CRON_SECRET")
    if (secret.length < 32 || !safeEqual(authorization, `Bearer ${secret}`)) {
      return json({ message: "Piekļuve liegta." }, 401)
    }
    return json({ claimed: await processJobs() })
  } catch (error) {
    return apiError(error, "darbu apstrāde")
  }
}
