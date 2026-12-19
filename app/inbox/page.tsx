import type { Metadata } from "next"
import { PublicHeader } from "@/components/brand"
import { Dashboard } from "@/components/dashboard"
import { PinForm } from "@/components/pin-form"
import { hasSession } from "@/lib/server/auth"
import { telegramEnabled } from "@/lib/server/jobs"

export const metadata: Metadata = { title: "Inbox", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

export default async function Inbox() {
  if (await hasSession()) return <Dashboard telegramActive={telegramEnabled()} />
  return <>
    <PublicHeader inbox />
    <main className="site-width login-layout"><PinForm /></main>
  </>
}
