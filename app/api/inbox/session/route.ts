import { z } from "zod"
import { endSession, startSession, validPin } from "@/lib/server/auth"
import { apiError, json, rateLimit, readJson, sameOrigin } from "@/lib/server/http"

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ message: "Nederīgs pieprasījuma avots." }, 403)
  try {
    const input = z.object({ pin: z.string().regex(/^\d{6,12}$/) }).safeParse(await readJson(request, 256))
    if (!input.success) return json({ message: "Ievadi PIN ar 6 līdz 12 cipariem." }, 422)
    const blocked = await rateLimit(request, "pin", 5, 40, 900)
    if (blocked) return blocked
    if (!validPin(input.data.pin)) return json({ message: "PIN kods nav pareizs." }, 401)
    await startSession()
    return json({ message: "Piekļuve apstiprināta." })
  } catch (error) {
    return apiError(error, "pieslēgšanās")
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return json({ message: "Nederīgs pieprasījuma avots." }, 403)
  await endSession()
  return json({ message: "Sesija pabeigta." })
}
