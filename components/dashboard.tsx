"use client"

import {
  ArrowUpRight, CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, Clock3, Inbox,
  LogOut, Mail, Phone, RefreshCw, Search, Send, Sparkles, UserRound, X,
} from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { Brand } from "@/components/brand"
import {
  pageSize, priorities, priorityLabels, statuses, statusLabels,
  type InboxData, type Lead, type LeadStatus,
} from "@/lib/leads"

const dateFormat = new Intl.DateTimeFormat("lv-LV", {
  timeZone: "Europe/Riga", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
})
const numberFormat = new Intl.NumberFormat("lv-LV")

function age(since: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
  const mins = Math.floor(seconds / 60)
  if (mins === 0) return `Pirms ${seconds} s`
  if (mins < 60) return `Pirms ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Pirms ${hours} h ${mins % 60} min`
  return `Pirms ${Math.floor(hours / 24)} d ${hours % 24} h`
}

function LeadCard({ lead, now, busy, telegramActive, onStatus, onRetry }: {
  lead: Lead; now: number; busy: boolean; telegramActive: boolean
  onStatus: (status: LeadStatus) => void; onRetry: (kind: "ai" | "telegram") => void
}) {
  const [expanded, setExpanded] = useState(false)
  const initials = lead.company.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("lv")
  const telegramLabel = {
    pending: "Telegram rindā", failed: "Telegram nosūtīšana neizdevās", done: "Telegram paziņojums nosūtīts",
  }[lead.telegram_status]

  return <article className="lead-card">
    <div className="lead-row">
      <div className="lead-identity">
        <span className="avatar" aria-hidden="true">{initials}</span>
        <div><h3>{lead.company}</h3><p>{lead.name} <span>·</span> {lead.industry}</p></div>
      </div>
      <span className={`priority ${lead.priority ?? "unevaluated"}`}>
        <i /> {lead.priority ? priorityLabels[lead.priority] : lead.ai_status === "failed" ? "Nav vērtējuma" : "Vērtēšanā"}
      </span>
      <time className="lead-age" dateTime={lead.created_at} title={dateFormat.format(new Date(lead.created_at))}>
        <Clock3 size={15} aria-hidden="true" /> {age(lead.created_at, now)}
      </time>
      <div className="select-wrap status-select">
        <select aria-label={`Statuss — ${lead.company}`} value={lead.status} disabled={busy}
          onChange={(event) => onStatus(event.target.value as LeadStatus)}>
          {statuses.map((status) => <option value={status} key={status}>{statusLabels[status]}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      <div className="row-actions">
        <a className="button call-button" href={`tel:${lead.phone}`}><Phone size={15} aria-hidden="true" /> Zvanīt</a>
        <button type="button" className="icon-button expand-button" onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded} aria-controls={`detail-${lead.id}`}
          aria-label={expanded ? "Aizvērt pieteikuma informāciju" : "Atvērt pieteikuma informāciju"}>
          <ChevronDown size={19} aria-hidden="true" />
        </button>
      </div>
    </div>
    <div id={`detail-${lead.id}`} hidden={!expanded} className="lead-detail">
      <div className="detail-grid">
        <div className="detail-info">
          <h4>Ko vēlas sasniegt?</h4>
          <p className="lead-goal">{lead.goal}</p>
          <dl>
            <div><dt>Mēneša apgrozījums</dt><dd>{lead.turnover}</dd></div>
            <div><dt>Saņemts</dt><dd>{dateFormat.format(new Date(lead.created_at))}</dd></div>
          </dl>
          <div className="contact-links">
            <a href={`mailto:${lead.email}`}><Mail size={15} aria-hidden="true" /> {lead.email}</a>
            <a href={`tel:${lead.phone}`}><Phone size={15} aria-hidden="true" /> {lead.phone}</a>
          </div>
        </div>
        <div className="ai-detail">
          <h4><Sparkles size={16} aria-hidden="true" /> AI novērtējums</h4>
          {lead.ai_status === "done" ? <>
            <p>{lead.ai_reason}</p>
            <h5>Sarunas sākums</h5>
            <p>{lead.ai_opener}</p>
          </> : lead.ai_status === "failed" ? <>
            <p>Novērtējums pašlaik nav pieejams.</p>
            <button type="button" className="button secondary retry-button" disabled={busy} onClick={() => onRetry("ai")}>
              <RefreshCw size={14} aria-hidden="true" /> Atkārtot AI novērtējumu
            </button>
          </> : <p>Pieteikums gaida novērtējumu.</p>}
        </div>
      </div>
      {telegramActive && <div className="delivery">
        <span><Send size={14} aria-hidden="true" /> {telegramLabel}</span>
        {lead.telegram_status === "failed" && (
          <button type="button" className="text-button" disabled={busy} onClick={() => onRetry("telegram")}>
            Nosūtīt Telegram vēlreiz
          </button>
        )}
      </div>}
    </div>
  </article>
}

export function Dashboard({ telegramActive }: { telegramActive: boolean }) {
  const [data, setData] = useState<InboxData | null>(null)
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("")
  const [priority, setPriority] = useState("")
  const [sort, setSort] = useState("recent")
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [clock, setClock] = useState(0)
  const [loadError, setLoadError] = useState("")
  const [actionMessage, setActionMessage] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let fetching = false
    async function refresh() {
      if (fetching || controller.signal.aborted) return
      fetching = true
      try {
        const search = new URLSearchParams({ q: query, sort, page: String(page) })
        if (status) search.set("status", status)
        if (priority) search.set("priority", priority)
        const response = await fetch(`/api/inbox/leads?${search}`, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        if (controller.signal.aborted) return
        if (response.status === 401) {
          window.location.replace("/inbox")
          return
        }
        const incoming = await response.json()
        if (!response.ok) throw new Error(incoming.message)
        if (controller.signal.aborted) return
        const maxPage = Math.max(1, Math.ceil(incoming.count / pageSize))
        if (page > maxPage) setPage(maxPage)
        setData(incoming)
        setClock(Date.now())
        setLoadError("")
      } catch {
        if (!controller.signal.aborted) setLoadError("Sarakstu neizdevās atjaunot. Mēģināsim vēlreiz.")
      } finally {
        fetching = false
      }
    }

    const first = window.setTimeout(refresh, 200)
    const interval = window.setInterval(refresh, 5000)
    return () => {
      controller.abort()
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [page, priority, query, sort, status, version])

  async function updateLead(lead: Lead, method: "PATCH" | "POST", payload: Record<string, string>) {
    if (busy) return
    setBusy(lead.id)
    setActionMessage("")
    try {
      const response = await fetch(`/api/inbox/leads/${lead.id}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      })
      if (response.status === 401) {
        window.location.replace("/inbox")
        return
      }
      const body = await response.json()
      setActionMessage(response.ok && method === "PATCH" ? "Statuss saglabāts." : body.message)
    } catch {
      setActionMessage("Darbību neizdevās apstiprināt. Pārbaudi pieteikumu.")
    } finally {
      setBusy(null)
      setVersion((previous) => previous + 1)
    }
  }

  async function logout() {
    setBusy("logout")
    try {
      const response = await fetch("/api/inbox/session", { method: "DELETE", signal: AbortSignal.timeout(10000) })
      if (!response.ok) throw new Error()
      window.location.replace("/inbox")
    } catch {
      setActionMessage("Neizdevās atslēgties. Mēģini vēlreiz.")
      setBusy(null)
    }
  }

  function reset() {
    setQuery("")
    setStatus("")
    setPriority("")
    setSort("recent")
    setPage(1)
  }

  const filtersActive = Boolean(query || status || priority || sort !== "recent")
  const stats = [
    { label: "Visi pieteikumi", value: data?.stats.total, Icon: Inbox },
    { label: "Jauni līdi", value: data?.stats.new, Icon: UserRound },
    { label: "Norunātas tikšanās", value: data?.stats.meetings, Icon: CalendarCheck },
  ]
  const totalPages = Math.max(1, Math.ceil((data?.count ?? 0) / pageSize))

  return <>
    <header className="site-header">
      <div className="site-width header-inner">
        <Brand />
        <nav className="dashboard-nav" aria-label="Galvenā navigācija">
          <Link className="header-link" href="/">Pieteikuma forma <ArrowUpRight size={14} aria-hidden="true" /></Link>
          <button type="button" className="button secondary logout-button" onClick={logout} disabled={Boolean(busy)}>
            <LogOut size={15} aria-hidden="true" /> Atslēgties
          </button>
        </nav>
      </div>
    </header>
    <main className="site-width dashboard">
      <div className="dashboard-head">
        <div><h1>Inbox</h1><p>Pārskati pieteikumus un seko saziņas gaitai.</p></div>
        <span className="live-refresh"><i /> Atjaunojas ik pēc 5 s</span>
      </div>
      <section className="stats-grid" aria-label="Pieteikumu statistika">
        {stats.map(({ label, value, Icon }) => <div className="stat-card" key={label}>
          <span className="stat-icon"><Icon size={20} aria-hidden="true" /></span>
          <div><p>{label}</p><strong>{value === undefined ? "—" : numberFormat.format(value)}</strong></div>
        </div>)}
      </section>
      <section className="dashboard-list" aria-labelledby="leads-title">
        <div className="list-heading">
          <h2 id="leads-title">Pieteikumi {data && <span>{numberFormat.format(data.count)}</span>}</h2>
          {filtersActive && <button className="text-button reset" type="button" onClick={reset}><X size={15} /> Notīrīt filtrus</button>}
        </div>
        <div className="toolbar">
          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <input type="search" aria-label="Meklēt pieteikumus" placeholder="Meklēt pēc vārda, uzņēmuma vai kontakta…"
              maxLength={100} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} />
          </label>
          <div className="select-wrap">
            <select aria-label="Filtrēt pēc statusa" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">Visi statusi</option>
              {statuses.map((item) => <option value={item} key={item}>{statusLabels[item]}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <div className="select-wrap">
            <select aria-label="Filtrēt pēc prioritātes" value={priority} onChange={(event) => { setPriority(event.target.value); setPage(1) }}>
              <option value="">Visas prioritātes</option>
              {priorities.map((item) => <option value={item} key={item}>{priorityLabels[item]}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <div className="select-wrap sort-select">
            <select aria-label="Kārtot pieteikumus" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1) }}>
              <option value="recent">Jaunākie vispirms</option>
              <option value="priority">Pēc prioritātes</option>
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        </div>
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        {actionMessage && <p className="action-message" role="status">{actionMessage}</p>}
        <div className="lead-list">
          {data?.leads.map((lead) => <LeadCard key={lead.id} lead={lead} now={clock} busy={Boolean(busy)} telegramActive={telegramActive}
            onStatus={(next) => updateLead(lead, "PATCH", { status: next })}
            onRetry={(kind) => updateLead(lead, "POST", { kind })} />)}
        </div>
        {data?.leads.length === 0 && <div className="empty-state">
          <span className="success-icon"><Inbox size={24} aria-hidden="true" /></span>
          <h3>{filtersActive ? "Pieteikumi nav atrasti" : "Vēl nav pieteikumu"}</h3>
          <p>{filtersActive ? "Maini meklējumu vai notīri filtrus." : "Jaunie pieteikumi šeit parādīsies automātiski."}</p>
        </div>}
        {!data && !loadError && <div className="empty-state" role="status">Ielādē pieteikumus…</div>}
        {totalPages > 1 && <nav className="pagination" aria-label="Pieteikumu lapas">
          <button className="icon-button" disabled={page <= 1} type="button" aria-label="Iepriekšējā lapa" onClick={() => setPage(page - 1)}><ChevronLeft size={19} /></button>
          <span>{page} / {totalPages}</span>
          <button className="icon-button" disabled={page >= totalPages} type="button" aria-label="Nākamā lapa" onClick={() => setPage(page + 1)}><ChevronRight size={19} /></button>
        </nav>}
      </section>
    </main>
  </>
}
