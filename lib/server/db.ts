import "server-only"

export function env(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Trūkst konfigurācijas mainīgā ${name}.`)
  return value
}

export async function db<T>(path: string, init?: RequestInit): Promise<T> {
  const base = (process.env.SUPABASE_REST_URL?.trim() || `${env("SUPABASE_URL").replace(/\/$/, "")}/rest/v1`)
    .replace(/\/$/, "")
  const key = process.env.SUPABASE_SECRET_KEY?.trim() || env("SUPABASE_SERVICE_ROLE_KEY")
  const headers = new Headers(init?.headers)
  headers.set("apikey", key)
  if (!key.startsWith("sb_secret_")) headers.set("Authorization", `Bearer ${key}`)
  if (init?.body) headers.set("Content-Type", "application/json")
  const response = await fetch(`${base}/${path}`, {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) throw new Error(`Supabase Data API kļūda (${response.status}).`)
  if (response.status === 204 || response.headers.get("content-length") === "0") return undefined as T
  const body = await response.text()
  return body ? JSON.parse(body) as T : undefined as T
}

export function rpc<T>(name: string, args: Record<string, unknown>) {
  return db<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) })
}
