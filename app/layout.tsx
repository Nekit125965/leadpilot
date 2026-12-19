import type { Metadata } from "next"
import "@fontsource-variable/manrope"
import "./globals.css"

export const metadata: Metadata = {
  title: { default: "LeadPilot — Pieteikums konsultācijai", template: "%s · LeadPilot" },
  description: "Piesakies konsultācijai un pastāsti, ko vēlies sasniegt savā uzņēmumā.",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="lv"><body>{children}</body></html>
}
