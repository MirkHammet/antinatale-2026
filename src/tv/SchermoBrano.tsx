import { useLayoutEffect, useRef, useState } from 'react'
import { formattaTempo, type StatoPlayer } from '../comune/player'
import TestoCanzone from '../comune/TestoCanzone'
import TestoDita from '../comune/TestoDita'
import type { Corrente } from './motore'

// Titolo, album e testo grande del brano in corso. Il testo si adatta allo schermo intero, su più colonne,
// senza scorrere: niente sincronizzazione, ma tutto sotto gli occhi.
export default function SchermoBrano({ corrente, stato }: { corrente: Extract<Corrente, { tipo: 'brano' }>; stato: StatoPlayer }) {
  const { brano, album, testo, versione, dita } = corrente
  const avanzamento = stato.durata_s ? Math.min(1, stato.posizione_s / stato.durata_s) : 0
  return (
    <div className="tv-brano">
      <header className="tv-brano-testa">
        <h1 className="titolo-bangers tv-titolo">{dita ? `Dita dei San Culamo · ${brano.titolo}` : brano.titolo}</h1>
        <p className="tv-sottotitolo anton">
          {brano.gruppo}
          {album ? ` · ${album.titolo}` : ''}
          {album?.anno ? ` (${album.anno})` : ''}
          {versione.tipo === 'live' ? ' · LIVE' : ''}
          {dita && dita.numero < dita.fino ? ` · recap fino al Dito ${dita.fino}` : ''}
        </p>
      </header>
      {dita ? (
        <div className="tv-testo-contenitore"><TestoDita testi={dita.testi} numero={dita.numero} className="tv-dita" /></div>
      ) : testo ? <TestoAdattato testo={testo} /> : <div className="tv-senza-testo marker">Niente testo per questo: improvvisate, maiali!</div>}
      <footer className="tv-brano-piede">
        <span>{stato.in_riproduzione ? '▶' : '⏸ PAUSA'}</span>
        <span>{formattaTempo(stato.posizione_s)}</span>
        <div className="tv-barra"><div style={{ width: `${avanzamento * 100}%` }} /></div>
        <span>{formattaTempo(stato.durata_s)}</span>
        {stato.prossimo && <span className="tv-prossimo">Poi: {stato.prossimo}</span>}
      </footer>
    </div>
  )
}

function TestoAdattato({ testo }: { testo: string }) {
  const contenitore = useRef<HTMLDivElement>(null)
  const interno = useRef<HTMLDivElement>(null)
  const [misura, setMisura] = useState({ colonne: 1, px: 40, aCapo: true })
  const [dimensioni, setDimensioni] = useState(0)

  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setDimensioni((d) => d + 1))
    if (contenitore.current) ro.observe(contenitore.current)
    return () => ro.disconnect()
  }, [])

  // Cerca la combinazione colonne/carattere più grande in cui il testo sta tutto nello schermo.
  useLayoutEffect(() => {
    const c = contenitore.current
    const el = interno.current
    if (!c || !el) return
    const entra = (colonne: number, px: number, aCapo: boolean) => {
      el.style.columnCount = String(colonne)
      el.style.fontSize = `${px}px`
      el.classList.toggle('a-capo', aCapo)
      if (el.scrollWidth > c.clientWidth + 1 || el.scrollHeight > c.clientHeight + 1) return false
      if (aCapo) return true
      // Senza andare a capo, ogni verso deve stare nella larghezza della sua colonna.
      for (const riga of el.children as HTMLCollectionOf<HTMLElement>) if (riga.scrollWidth > riga.clientWidth + 1) return false
      return true
    }
    const cerca = (aCapo: boolean) => {
      let migliore = { colonne: 3, px: 0, aCapo }
      for (const colonne of [1, 2, 3, 4]) {
        let basso = 14
        let alto = 96
        if (!entra(colonne, basso, aCapo)) continue
        while (alto - basso > 1) {
          const m = Math.floor((basso + alto) / 2)
          if (entra(colonne, m, aCapo)) basso = m
          else alto = m
        }
        if (basso > migliore.px) migliore = { colonne, px: basso, aCapo }
      }
      return migliore
    }
    // Prima si prova senza spezzare i versi (si legge meglio); se il carattere diventa troppo piccolo, si va a capo.
    let migliore = cerca(false)
    const conACapo = cerca(true)
    if (conACapo.px >= migliore.px * 1.25) migliore = conACapo
    if (!migliore.px) migliore = { colonne: 4, px: 14, aCapo: true }
    entra(migliore.colonne, migliore.px, migliore.aCapo)
    setMisura(migliore)
  }, [testo, dimensioni])

  return (
    <div className="tv-testo-contenitore" ref={contenitore}>
      <TestoCanzone testo={testo} className={`tv-testo ${misura.aCapo ? 'a-capo' : ''}`} ref={interno}
        style={{ columnCount: misura.colonne, fontSize: misura.px }} />
    </div>
  )
}
