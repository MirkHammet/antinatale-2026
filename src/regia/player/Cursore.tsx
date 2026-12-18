import { useEffect, useRef, useState } from 'react'

// Cursore che segue il player ma, mentre lo trascini, non si fa riportare indietro dagli aggiornamenti.
// Senza "live" manda il valore al rilascio; con "live" lo manda anche durante il trascinamento (al massimo ogni 150 ms),
// così il volume cambia mentre muovi il dito.
export default function Cursore(p: {
  max: number
  valore: number
  disabilitato?: boolean
  etichetta: string
  live?: boolean
  className?: string
  quandoRilasci: (v: number) => void
}) {
  const [trascino, setTrascino] = useState<number | null>(null)
  const ultimoInvio = useRef(0)
  const inSospeso = useRef<number | null>(null)

  useEffect(() => () => { if (inSospeso.current) window.clearTimeout(inSospeso.current) }, [])

  const cambia = (v: number) => {
    setTrascino(v)
    if (!p.live) return
    const adesso = Date.now()
    if (inSospeso.current) window.clearTimeout(inSospeso.current)
    if (adesso - ultimoInvio.current > 150) {
      ultimoInvio.current = adesso
      p.quandoRilasci(v)
    } else {
      inSospeso.current = window.setTimeout(() => {
        ultimoInvio.current = Date.now()
        inSospeso.current = null
        p.quandoRilasci(v)
      }, 150)
    }
  }
  const rilascia = () => {
    if (inSospeso.current) {
      window.clearTimeout(inSospeso.current)
      inSospeso.current = null
    }
    if (trascino != null) p.quandoRilasci(trascino)
    setTrascino(null)
  }
  return (
    <input type="range" className={`cursore ${p.className ?? ''}`} min={0} max={p.max} step={1} value={trascino ?? p.valore}
      disabled={p.disabilitato} aria-label={p.etichetta}
      onChange={(e) => cambia(Number(e.target.value))}
      onPointerUp={rilascia} onTouchEnd={rilascia} onKeyUp={rilascia} onBlur={() => setTrascino(null)} />
  )
}
