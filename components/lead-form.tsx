"use client"

import { ArrowRight, Check, ChevronDown, LockKeyhole } from "lucide-react"
import { useRef, useState, type FormEvent, type ReactNode } from "react"
import { z } from "zod"
import { industries, leadSchema, turnovers, type LeadInput } from "@/lib/leads"

type Errors = Partial<Record<keyof LeadInput, string[]>>

function Field({ name, label, error, children }: {
  name: string; label: string; error?: string; children: ReactNode
}) {
  return <div className="field">
    <label htmlFor={name}>{label} <span aria-hidden="true">*</span></label>
    {children}
    {error && <span id={`${name}-error`} className="field-error">{error}</span>}
  </div>
}

export function LeadForm() {
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState("")
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [length, setLength] = useState(0)
  const submissionId = useRef<string | null>(null)
  const pendingRef = useRef(false)
  const successRef = useRef<HTMLHeadingElement>(null)

  function fieldProps(name: keyof LeadInput) {
    return {
      id: name, name, required: true,
      "aria-invalid": Boolean(errors[name]),
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pendingRef.current) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const result = leadSchema.safeParse(values)
    if (!result.success) {
      const fields = z.flattenError(result.error).fieldErrors
      setErrors(fields)
      setMessage("Pārbaudi atzīmētos laukus.")
      const firstInvalid = Object.keys(fields)[0]
      if (firstInvalid) document.getElementById(firstInvalid)?.focus()
      return
    }

    pendingRef.current = true
    setPending(true)
    setErrors({})
    setMessage("")
    try {
      submissionId.current ??= crypto.randomUUID()
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...result.data, submissionId: submissionId.current, website: values.website }),
        signal: AbortSignal.timeout(20000),
      })
      const body = await response.json()
      if (!response.ok) {
        setErrors(body.fields ?? {})
        setMessage(body.message)
        const firstInvalid = Object.keys(body.fields ?? {})[0]
        if (firstInvalid) document.getElementById(firstInvalid)?.focus()
        return
      }
      setSent(true)
      requestAnimationFrame(() => successRef.current?.focus())
    } catch {
      setMessage("Savienojums neizdevās. Mēģini iesniegt vēlreiz.")
    } finally {
      setPending(false)
      pendingRef.current = false
    }
  }

  if (sent) return <section className="form-panel success-panel">
    <span className="success-icon"><Check size={28} aria-hidden="true" /></span>
    <h2 tabIndex={-1} ref={successRef}>Pieteikums saņemts!</h2>
    <p>Paldies, ka pastāstīji par savu mērķi. Sazināsimies ar tevi, izmantojot norādīto kontaktinformāciju.</p>
    <button className="button secondary" onClick={() => {
      submissionId.current = null
      setLength(0)
      setSent(false)
    }}>Iesniegt vēl vienu pieteikumu</button>
  </section>

  return <section className="form-panel" aria-labelledby="form-title">
    <h2 id="form-title">Piesakies sarunai</h2>
    <p className="panel-intro">Norādi kontaktinformāciju un īsi apraksti savu mērķi.</p>
    <form onSubmit={submit} noValidate aria-busy={pending}>
      <div className="form-fields">
        <Field name="name" label="Vārds" error={errors.name?.[0]}>
          <input {...fieldProps("name")} autoComplete="name" maxLength={100} placeholder="Tavs vārds" />
        </Field>
        <Field name="phone" label="Telefons" error={errors.phone?.[0]}>
          <input {...fieldProps("phone")} type="tel" autoComplete="tel" maxLength={32} placeholder="+371 2XXXXXXX" />
        </Field>
        <Field name="email" label="E-pasts" error={errors.email?.[0]}>
          <input {...fieldProps("email")} type="email" autoComplete="email" maxLength={254} placeholder="vards@uznemums.lv" />
        </Field>
        <Field name="company" label="Uzņēmums" error={errors.company?.[0]}>
          <input {...fieldProps("company")} autoComplete="organization" maxLength={150} placeholder="Uzņēmuma nosaukums" />
        </Field>
        <Field name="industry" label="Nozare" error={errors.industry?.[0]}>
          <div className="select-wrap">
            <select {...fieldProps("industry")} defaultValue="">
              <option value="" disabled>Izvēlies nozari</option>
              {industries.map((industry) => <option key={industry}>{industry}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        </Field>
        <Field name="turnover" label="Mēneša apgrozījums" error={errors.turnover?.[0]}>
          <div className="select-wrap">
            <select {...fieldProps("turnover")} defaultValue="">
              <option value="" disabled>Izvēlies intervālu</option>
              {turnovers.map((turnover) => <option key={turnover}>{turnover}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        </Field>
        <div className="field-full">
          <Field name="goal" label="Ko vēlies sasniegt?" error={errors.goal?.[0]}>
            <textarea {...fieldProps("goal")} maxLength={1500} rows={4} onChange={(event) => setLength(event.target.value.length)}
              placeholder="Piemēram, vēlos nākamo trīs mēnešu laikā palielināt kvalificēto pieteikumu skaitu." />
          </Field>
          <div className="form-hint"><span>Mērķī neiekļauj kontaktinformāciju.</span><span>{length} / 1500</span></div>
        </div>
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Tīmekļvietne</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {message && <p className="form-error" role="alert">{message}</p>}
      <button className="button primary form-submit" type="submit" disabled={pending}>
        {pending ? "Iesniedz…" : "Iesniegt pieteikumu"} <ArrowRight size={18} aria-hidden="true" />
      </button>
      <p className="form-privacy"><LockKeyhole size={13} aria-hidden="true" /> Kontaktinformāciju izmantosim, lai sazinātos par pieteikumu.</p>
    </form>
  </section>
}
