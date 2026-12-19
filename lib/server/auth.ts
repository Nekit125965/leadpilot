import "server-only"
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { env } from "./db"

const secure = process.env.NODE_ENV === "production"
const cookieName = secure ? "__Host-leadpilot-session" : "leadpilot-session"
const lifetime = 60 * 60 * 8
const cookieOptions = { httpOnly: true, secure, sameSite: "lax", path: "/" } as const

export function safeEqual(a: string, b: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest()
  return timingSafeEqual(digest(a), digest(b))
}

export function validPin(pin: string) {
  const expected = env("INBOX_PIN")
  if (!/^\d{6,12}$/.test(expected)) throw new Error("INBOX_PIN jābūt 6 līdz 12 cipariem.")
  return safeEqual(expected, pin)
}

function sign(payload: string) {
  const secret = env("SESSION_SECRET")
  if (secret.length < 32) throw new Error("SESSION_SECRET ir pārāk īss.")
  return createHmac("sha256", secret).update(`session:${env("INBOX_PIN")}:${payload}`).digest("base64url")
}

export async function startSession() {
  const expiry = Math.floor(Date.now() / 1000) + lifetime
  const payload = `${expiry}.${randomBytes(18).toString("base64url")}`
  const store = await cookies()
  store.set(cookieName, `${payload}.${sign(payload)}`, { ...cookieOptions, maxAge: lifetime })
}

export async function endSession() {
  const store = await cookies()
  store.set(cookieName, "", { ...cookieOptions, maxAge: 0 })
}

export async function hasSession() {
  const value = (await cookies()).get(cookieName)?.value
  if (!value || !/^\d{10}\.[\w-]{24}\.[\w-]{43}$/.test(value)) return false
  const [expiry, nonce, signature] = value.split(".")
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return false
  return safeEqual(signature, sign(`${expiry}.${nonce}`))
}
