import { after } from "next/server"
import { z } from "zod"
import { statuses, type Lead } from "@/lib/leads"
import { hasSession } from "@/lib/server/auth"
import { db, rpc } from "@/lib/server/db"
import { apiError, json, readJson, sameOrigin } from "@/lib/server/http"
import { runJobs, telegramEnabled } from "@/lib/server/jobs"

export const maxDuration = 35
type Context = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return json({ message: "Nederīgs pieprasījuma avots." }, 403)
  try {
    if (!await hasSession()) return json({ message: "Pieslēdzies vēlreiz." }, 401)
    const leadId = z.uuid().safeParse((await params).id)
    if (!leadId.success) return json({ message: "Pieteikums nav atrasts." }, 404)
    const input = z.object({ status: z.enum(statuses) }).safeParse(await readJson(request, 256))
    if (!input.success) return json({ message: "Izvēlies derīgu statusu." }, 422)
    const query = new URLSearchParams({ id: `eq.${leadId.data}`, select: "id,status" })
    const [updated] = await db<Pick<Lead, "id" | "status">[]>(`leads?${query}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(input.data),
    })
    if (!updated) return json({ message: "Pieteikums nav atrasts." }, 404)
    return json(updated)
  } catch (error) {
    return apiError(error, "statusa maiņa")
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return json({ message: "Nederīgs pieprasījuma avots." }, 403)
  try {
    if (!await hasSession()) return json({ message: "Pieslēdzies vēlreiz." }, 401)
    const leadId = z.uuid().safeParse((await params).id)
    if (!leadId.success) return json({ message: "Pieteikums nav atrasts." }, 404)
    const input = z.object({ kind: z.enum(["ai", "telegram"]) }).safeParse(await readJson(request, 256))
    if (!input.success) return json({ message: "Izvēlies derīgu atkārtošanas darbību." }, 422)
    if (input.data.kind === "telegram" && !telegramEnabled()) {
      return json({ message: "Telegram paziņojumi pašlaik ir izslēgti." }, 409)
    }
    const id = leadId.data
    const retried = await rpc<boolean>("retry_lead_job", { p_id: id, p_kind: input.data.kind })
    if (!retried) return json({ message: "Šo darbību pašlaik nevar atkārtot. Atjauno sarakstu." }, 409)
    after(() => runJobs(id))
    return json({ message: "Darbība atkārtoti pievienota rindai." }, 202)
  } catch (error) {
    return apiError(error, "apstrādes atkārtošana")
  }
}
