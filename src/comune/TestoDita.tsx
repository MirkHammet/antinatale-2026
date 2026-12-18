import { useEffect, useRef } from 'react'
import TestoCanzone from './TestoCanzone'

export type TestoDito = { numero: number; testo: string | null }

// Testi cumulativi delle Dita dei San Culamo: tutti i Dito dal primo fino a quello arrivato,
// con quello in riproduzione evidenziato e lo scorrimento automatico su di lui. TV e pagina Live.
export default function TestoDita({ testi, numero, className }: { testi: TestoDito[]; numero: number; className?: string }) {
  const contenitore = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = contenitore.current?.querySelector('.dito-attivo')
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }, [numero, testi.length])
  return (
    <div className={['testo-dita', className].filter(Boolean).join(' ')} ref={contenitore}>
      {testi.map((t) => (
        <section key={t.numero} className={`dito ${t.numero === numero ? 'dito-attivo' : ''}`}>
          <h3 className="dito-titolo">🖕 Dito {t.numero}</h3>
          {t.testo ? <TestoCanzone testo={t.testo} className="testo-brano" /> : <p className="nota">Senza testo: improvvisate.</p>}
        </section>
      ))}
    </div>
  )
}
