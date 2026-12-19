import Link from "next/link"
import { ArrowUpRight, Sprout } from "lucide-react"

export function Brand() {
  return <Link href="/" className="brand" aria-label="LeadPilot sākumlapa">
    <span className="brand-mark"><Sprout size={19} strokeWidth={2.2} aria-hidden="true" /></span>
    LeadPilot
  </Link>
}

export function PublicHeader({ inbox = false }: { inbox?: boolean }) {
  return <header className="site-header">
    <div className="site-width header-inner">
      <Brand />
      {inbox
        ? <Link className="header-link" href="/">Pieteikuma forma <ArrowUpRight size={15} aria-hidden="true" /></Link>
        : <Link className="header-link" href="/inbox">Inbox <ArrowUpRight size={15} aria-hidden="true" /></Link>}
    </div>
  </header>
}
