import "server-only"
import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import { env, rpc } from "./db"

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } })
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin || request.headers.get("sec-fetch-site") === "cross-site") return false
  if (origin === new URL(request.url).origin) return true
  return Boolean(process.env.APP_URL && origin === new URL(process.env.APP_URL).origin)
}

export class InputError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export async function readJson(request: Request, limit: number): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new InputError(415, "Pieprasījumam jābūt JSON formātā.")
  }
  const tooLarge = () => new InputError(413, "Iesniegtie dati ir pārāk gari.")
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge()
  const reader = request.body?.getReader()
  if (!reader) throw new InputError(400, "Pieprasījumā trūkst datu.")

  const decoder = new TextDecoder("utf-8", { fatal: true })
  let bytes = 0
  let body = ""
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) {
        void reader.cancel().catch(() => undefined)
        throw tooLarge()
      }
      body += decoder.decode(value, { stream: true })
    }
    return JSON.parse(body + decoder.decode())
  } catch (error) {
    if (error instanceof InputError) throw error
    throw new InputError(400, "Pieprasījuma datus nevar nolasīt.")
  }
}

export function apiError(error: unknown, action: string) {
  if (error instanceof InputError) return json({ message: error.message }, error.status)
  console.error(`LeadPilot: ${action} neizdevās.`, error instanceof Error ? error.name : "UnknownError")
  return json({ message: "Pakalpojums pašlaik nav pieejams. Mēģini vēlreiz." }, 503)
}

export async function rateLimit(
  request: Request,
  scope: "pin" | "form",
  perClient: number,
  global: number,
  seconds: number,
) {
  const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null
  const address = forwarded?.split(",")[0].trim() ?? ""
  const identifier = isIP(address) ? address : "unavailable"
  const bucket = createHmac("sha256", env("SESSION_SECRET")).update(identifier).digest("hex")
  const clientWait = await rpc<number>("take_rate_limit", {
    p_bucket: `${scope}:${bucket}`, p_limit: perClient, p_seconds: seconds,
  })
  const wait = clientWait || await rpc<number>("take_rate_limit", {
    p_bucket: `${scope}:all`, p_limit: global, p_seconds: seconds,
  })
  if (!wait) return null
  return json({ message: "Pārāk daudz mēģinājumu. Uzgaidi un mēģini vēlreiz." }, 429, { "Retry-After": String(wait) })
}
