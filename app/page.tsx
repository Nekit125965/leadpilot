import { ArrowDownRight, Check } from "lucide-react"
import { PublicHeader } from "@/components/brand"
import { LeadForm } from "@/components/lead-form"

export default function Home() {
  return <>
    <PublicHeader />
    <main className="site-width public-layout">
      <aside className="hero">
        <div className="hero-top"><span className="hero-dot" /> Pieteikums konsultācijai</div>
        <div className="hero-content">
          <h1>Kur vēlies aizvest savu <em>uzņēmumu?</em></h1>
          <p>Pastāsti par savu mērķi. Sazināsimies, lai pārrunātu iespējamos nākamos soļus.</p>
        </div>
        <div className="hero-bottom">
          <span><Check size={17} aria-hidden="true" /> Aizpildīšana aizņem apmēram 2 minūtes</span>
          <ArrowDownRight className="hero-arrow" size={26} aria-hidden="true" />
        </div>
      </aside>
      <LeadForm />
    </main>
  </>
}
