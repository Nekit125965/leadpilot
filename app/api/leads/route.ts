import { after } from "next/server"
import { z } from "zod"
import { submissionSchema } from "@/lib/leads"
import { db } from "@/lib/server/db"
import { apiError, json, rateLimit, readJson, sameOrigin } from "@/lib/server/http"
import { runJobs, telegramEnabled } from "@/lib/server/jobs"

export const maxDuration = 35

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ message: "Nederīgs pieprasījuma avots." }, 403)
  try {
    const submission = submissionSchema.safeParse(await readJson(request, 9000))
    if (!submission.success) {
      return json({ message: "Pārbaudi ievadītos laukus.", fields: z.flattenError(submission.error).fieldErrors }, 422)
    }
    if (submission.data.website) return json({ message: "Pieteikumu neizdevās iesniegt." }, 422)
    const blocked = await rateLimit(request, "form", 5, 120, 600)
    if (blocked) return blocked

    const id = submission.data.submissionId
    const { name, phone, email, company, industry, turnover, goal } = submission.data
    await db("leads?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        id, name, phone, email, company, industry, turnover, goal,
        ...(telegramEnabled() ? {} : { telegram_next_at: null }),
      }),
    })
    after(() => runJobs(id))
    return json({ message: "Pieteikums saņemts." }, 201)
  } catch (error) {
    return apiError(error, "pieteikuma saglabāšana")
  }
}
