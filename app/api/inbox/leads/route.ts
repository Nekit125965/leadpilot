import { z } from "zod"
import { pageSize, priorities, statuses, type InboxData } from "@/lib/leads"
import { hasSession } from "@/lib/server/auth"
import { rpc } from "@/lib/server/db"
import { apiError, json } from "@/lib/server/http"

const filters = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  sort: z.enum(["recent", "priority"]).default("recent"),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
})

export async function GET(request: Request) {
  try {
    if (!await hasSession()) return json({ message: "Pieslēdzies, lai skatītu pieteikumus." }, 401)
    const result = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!result.success) return json({ message: "Pārbaudi meklēšanas filtrus." }, 422)
    const { q, status, priority, sort, page } = result.data
    return json(await rpc<InboxData>("list_inbox", {
      p_query: q, p_status: status ?? null, p_priority: priority ?? null,
      p_sort: sort, p_page: page, p_size: pageSize,
    }))
  } catch (error) {
    return apiError(error, "pieteikumu ielāde")
  }
}
