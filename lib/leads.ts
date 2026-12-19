import { z } from "zod"

export const industries = [
  "Pakalpojumi", "Tirdzniecība", "E-komercija", "Ražošana", "Tehnoloģijas",
  "Būvniecība", "Veselība un skaistumkopšana", "Izglītība", "Cita nozare",
] as const

export const turnovers = [
  "Līdz 5 000 €", "5 000–20 000 €", "20 001–50 000 €",
  "50 001–100 000 €", "Virs 100 000 €",
] as const

export const statuses = ["new", "called", "meeting", "closed"] as const
export const priorities = ["hot", "warm", "cold"] as const
export const statusLabels = {
  new: "Jauns", called: "Piezvanīts", meeting: "Tikšanās norunāta", closed: "Nav aktuāls",
} as const
export const priorityLabels = { hot: "Karsts", warm: "Silts", cold: "Auksts" } as const

export type LeadStatus = (typeof statuses)[number]
export type Priority = (typeof priorities)[number]
export type JobStatus = "pending" | "done" | "failed"

const required = (max: number, message: string) => z.string({ error: message })
  .trim().min(1, message).max(max, `Maksimālais garums ir ${max} rakstzīmes.`)
  .refine((value) => !/[\x00-\x1f\x7f]/.test(value), "Izmanto tekstu bez vadības rakstzīmēm.")

export const leadSchema = z.object({
  name: required(100, "Ievadi vārdu."),
  phone: z.string().trim().min(1, "Ievadi telefona numuru.").max(32)
    .regex(/^\+?[0-9][0-9 ().-]*$/, "Ievadi derīgu telefona numuru.")
    .transform((value) => value.replace(/[^\d+]/g, ""))
    .refine((value) => /^\+?\d{7,15}$/.test(value), "Telefona numurā jābūt 7 līdz 15 cipariem."),
  email: z.string().trim().min(1, "Ievadi e-pasta adresi.").max(254)
    .pipe(z.email("Ievadi derīgu e-pasta adresi.")),
  company: required(150, "Ievadi uzņēmuma nosaukumu."),
  industry: z.enum(industries, { error: "Izvēlies nozari." }),
  turnover: z.enum(turnovers, { error: "Izvēlies mēneša apgrozījumu." }),
  goal: z.string().trim().min(8, "Apraksti savu mērķi vismaz 8 rakstzīmēs.")
    .max(1500, "Maksimālais garums ir 1500 rakstzīmes.")
    .refine((value) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value), "Izmanto tekstu bez vadības rakstzīmēm."),
})

export const submissionSchema = leadSchema.extend({
  submissionId: z.uuid(),
  website: z.string().max(250).optional(),
})

export type LeadInput = z.infer<typeof leadSchema>
export type Lead = LeadInput & {
  id: string
  created_at: string
  status: LeadStatus
  priority: Priority | null
  ai_reason: string | null
  ai_opener: string | null
  ai_status: JobStatus
  telegram_status: JobStatus
  telegram_sent_at: string | null
}

export type InboxData = {
  leads: Lead[]
  count: number
  stats: { total: number; new: number; meetings: number }
}

export const pageSize = 25
