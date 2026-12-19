"use client"

import { ArrowRight, LockKeyhole } from "lucide-react"
import { useState, type FormEvent } from "react"

export function PinForm() {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setMessage("")
    try {
      const pin = new FormData(event.currentTarget).get("pin")
      const response = await fetch("/api/inbox/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
        signal: AbortSignal.timeout(15000),
      })
      if (response.ok) {
        window.location.reload()
        return
      }
      setMessage((await response.json()).message)
    } catch {
      setMessage("Savienojums neizdevās. Mēģini vēlreiz.")
    } finally {
      setPending(false)
    }
  }

  return <section className="form-panel login-panel">
    <span className="success-icon"><LockKeyhole size={23} aria-hidden="true" /></span>
    <h1>Atver Inbox</h1>
    <p className="panel-intro">Ievadi PIN kodu, lai piekļūtu pieteikumiem.</p>
    <form onSubmit={submit} aria-busy={pending}>
      <div className="field">
        <label htmlFor="pin">PIN kods</label>
        <input id="pin" name="pin" type="password" inputMode="numeric" autoComplete="current-password"
          pattern="[0-9]{6,12}" minLength={6} maxLength={12} required
          title="Ievadi 6 līdz 12 ciparus" aria-describedby={message ? "pin-error" : undefined} />
      </div>
      {message && <p id="pin-error" className="form-error" role="alert">{message}</p>}
      <button className="button primary form-submit" type="submit" disabled={pending}>
        {pending ? "Pārbauda…" : "Pieslēgties"} <ArrowRight size={18} aria-hidden="true" />
      </button>
    </form>
  </section>
}
