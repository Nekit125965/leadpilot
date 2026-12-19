import "server-only"
import { priorityLabels, type Lead } from "@/lib/leads"
import { evaluateLead } from "./ai"
import { db, env, rpc } from "./db"

type JobLead = Lead & {
  lease_token: string
  ai_attempts: number
  ai_next_at: string | null
  telegram_attempts: number
  telegram_next_at: string | null
  telegram_message_id: number | null
}

export function telegramEnabled() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim())
}

class TelegramError extends Error {
  constructor(readonly retryAfter: number) {
    super("Telegram API kļūda.")
  }
}

async function notifyTelegram(lead: JobLead) {
  const inbox = new URL("/inbox", env("APP_URL")).toString()
  const token = env("TELEGRAM_BOT_TOKEN")
  const priority = lead.priority ? priorityLabels[lead.priority] : "Vēl nav novērtēts"
  const response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token).replace("%3A", ":")}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(4500),
    redirect: "error",
    body: JSON.stringify({
      chat_id: env("TELEGRAM_CHAT_ID"),
      text: [
        "Jauns LeadPilot pieteikums",
        `Uzņēmums: ${lead.company}`,
        `Prioritāte: ${priority}`,
        ...(lead.ai_reason ? [`Pamatojums: ${lead.ai_reason}`] : []),
        "",
        `Atvērt Inbox: ${inbox}`,
      ].join("\n"),
      link_preview_options: { is_disabled: true },
    }),
  })
  const data = await response.json()
  if (!response.ok || !data.ok || !Number.isSafeInteger(data.result?.message_id)) {
    throw new TelegramError(Number(data.parameters?.retry_after) || 0)
  }
  return data.result.message_id as number
}

function due(date: string | null) {
  return date !== null && Date.parse(date) <= Date.now()
}

function nextAttempt(attempts: number, providerDelay = 0) {
  const delays = [30, 60, 300, 900, 3600]
  const delay = delays[attempts - 1]
  return delay ? new Date(Date.now() + Math.max(delay, providerDelay) * 1000).toISOString() : null
}

async function save(lead: JobLead, patch: Partial<Omit<JobLead, "lease_token">> & { lease_until?: null; lease_token?: null }) {
  const query = new URLSearchParams({ id: `eq.${lead.id}`, lease_token: `eq.${lead.lease_token}`, select: "id" })
  const result = await db<{ id: string }[]>(`leads?${query}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  })
  if (!result.length) throw new Error("Darba rezervācija vairs nav aktīva.")
}

async function processJob(lead: JobLead) {
  try {
    if (due(lead.ai_next_at)) {
      const attempts = lead.ai_attempts + 1
      const evaluation = await evaluateLead(lead).catch((error: unknown) => {
        console.warn("LeadPilot: Groq novērtējums neizdevās.", error instanceof Error ? error.name : "UnknownError")
        return null
      })
      if (evaluation) {
        lead.priority = evaluation.priority
        lead.ai_reason = evaluation.reason
      }
      try {
        await save(lead, evaluation ? {
          priority: evaluation.priority, ai_reason: evaluation.reason, ai_opener: evaluation.opener,
          ai_status: "done", ai_attempts: attempts, ai_next_at: null,
        } : {
          ai_status: "failed", ai_attempts: attempts, ai_next_at: nextAttempt(attempts),
        })
      } catch {
        // A temporary write error should not prevent the Telegram attempt.
        console.error("LeadPilot: AI statusu neizdevās saglabāt.")
      }
    }

    if (due(lead.telegram_next_at)) {
      if (!telegramEnabled()) {
        await save(lead, { telegram_next_at: null })
        return
      }

      const attempts = lead.telegram_attempts + 1
      const delivery = await notifyTelegram(lead).then(
        (id) => ({ id }),
        (error: unknown) => {
          console.warn("LeadPilot: Telegram paziņojumu neizdevās nosūtīt.", error instanceof Error ? error.name : "UnknownError")
          return { delay: error instanceof TelegramError ? error.retryAfter : 0 }
        },
      )
      await save(lead, "id" in delivery ? {
        telegram_status: "done", telegram_attempts: attempts, telegram_next_at: null,
        telegram_sent_at: new Date().toISOString(), telegram_message_id: delivery.id,
      } : {
        telegram_status: "failed", telegram_attempts: attempts,
        telegram_next_at: nextAttempt(attempts, delivery.delay),
      })
    }
  } finally {
    await save(lead, { lease_token: null, lease_until: null })
  }
}

export async function processJobs(id?: string) {
  const jobs = await rpc<JobLead[]>("claim_lead_jobs", { p_id: id ?? null, p_limit: id ? 1 : 5 })
  const outcomes = await Promise.allSettled(jobs.map(processJob))
  if (outcomes.some((outcome) => outcome.status === "rejected")) {
    console.error("LeadPilot: dažu darbu rezultātus neizdevās saglabāt.")
  }
  return jobs.length
}

export async function runJobs(id: string) {
  try {
    await processJobs(id)
  } catch {
    console.error("LeadPilot: tūlītējā apstrāde neizdevās. Darbs paliek rindā.")
  }
}
