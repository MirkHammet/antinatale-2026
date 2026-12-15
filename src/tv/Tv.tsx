import { useEffect, useState, useSyncExternalStore } from 'react'
import { SchermoAccesso, useSessione } from '../comune/sessione'
import { useSerata } from '../comune/usaDati'
import { Motore } from './motore'
import { sincronizzaProiezioni } from './proiezioni'
import { SCHERMI_TV } from './giochi/registro'
import SchermoBrano from './SchermoBrano'
import SchermoClassifica from './SchermoClassifica'
import SchermoLogo from './SchermoLogo'

// Player e TV: gira sul Mac collegato alla TV, aperto dal server locale (doppio clic su "Antinatale Player").
export default function Tv() {
  const { sessione, profilo, esci } = useSessione()
  if (!sessione) return <SchermoAccesso sottotitolo="Player e TV · accesso staff" />
  if (!profilo) return <div className="schermo-centrale"><p className="marker">Carico...</p></div>
  if (profilo.ruolo !== 'staff') {
    return (
      <div className="schermo-centrale">
        <div className="scheda accesso">
          <p className="marker">STAFF ONLY: il player lo accende solo la regia.</p>
          <button className="secondario" onClick={esci}>Esci</button>
        </div>
      </div>
    )
  }
  return <Player />
}

function Player() {
  const [motore, setMotore] = useState<Motore | null>(null)
  const [erroreAvvio, setErroreAvvio] = useState<string | null>(null)

  useEffect(() => {
    const m = new Motore()
    setMotore(m)
    m.avvia().catch((e) => setErroreAvvio(e instanceof Error ? e.message : String(e)))
    return () => m.ferma()
  }, [])

  // La cartella Proiezioni si rilegge a ogni avvio, ogni due minuti (conversioni finite) e su comando della regia.
  useEffect(() => {
    if (!motore) return
    const rileggi = () => sincronizzaProiezioni().then((e) => e && motore.avvisa(e))
    rileggi()
    const t = window.setInterval(rileggi, 120_000)
    window.addEventListener('antinatale-rileggi-proiezioni', rileggi)
    return () => {
      clearInterval(t)
      window.removeEventListener('antinatale-rileggi-proiezioni', rileggi)
    }
  }, [motore])

  if (erroreAvvio) return <div className="schermo-centrale"><p className="errore">Il player non parte: {erroreAvvio}</p></div>
  if (!motore) return null
  return <Schermo motore={motore} />
}

// Scorciatoie da tastiera sul Mac (piano B se tablet e telefono non rispondono).
const TASTI: Record<string, [string, Record<string, unknown>?]> = {
  ' ': ['play_pausa'],
  k: ['play_pausa'],
  ArrowRight: ['prossimo'],
  n: ['prossimo'],
  ArrowLeft: ['precedente'],
  p: ['precedente'],
  ArrowUp: ['volume', { delta: 0.05 }],
  ArrowDown: ['volume', { delta: -0.05 }],
  '+': ['volume', { delta: 0.05 }],
  '-': ['volume', { delta: -0.05 }],
  l: ['cerca', { delta_s: 10 }],
  j: ['cerca', { delta_s: -10 }],
  s: ['stop'],
  a: ['vista', { vista: 'auto' }],
  t: ['vista', { vista: 'testo' }],
  c: ['vista', { vista: 'classifica' }],
  g: ['vista', { vista: 'logo' }],
}

function Schermo({ motore }: { motore: Motore }) {
  const ist = useSyncExternalStore(motore.ascolta, motore.leggi)
  const serata = useSerata()
  const [mostraAiuto, setMostraAiuto] = useState(false)
  const [cursore, setCursore] = useState(true)

  useEffect(() => {
    const premi = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'f') {
        if (document.fullscreenElement) document.exitFullscreen()
        else document.documentElement.requestFullscreen().catch(() => undefined)
        return
      }
      if (e.key === 'h' || e.key === '?') return setMostraAiuto((v) => !v)
      const azione = TASTI[e.key]
      if (!azione) return
      e.preventDefault()
      motore.esegui(azione[0], azione[1]).catch((err) => motore.avvisa(err.message))
    }
    window.addEventListener('keydown', premi)
    return () => window.removeEventListener('keydown', premi)
  }, [motore])

  // Il puntatore sparisce dopo 3 secondi fermo: sulla TV non serve.
  useEffect(() => {
    let t = window.setTimeout(() => setCursore(false), 3000)
    const muovi = () => {
      setCursore(true)
      clearTimeout(t)
      t = window.setTimeout(() => setCursore(false), 3000)
    }
    window.addEventListener('mousemove', muovi)
    return () => {
      clearTimeout(t)
      window.removeEventListener('mousemove', muovi)
    }
  }, [])

  const { corrente, stato } = ist
  const proiezione = corrente?.tipo === 'proiezione'
  useEffect(() => {
    document.body.classList.toggle('proiezione-attiva', proiezione)
  }, [proiezione])

  const gioco = serata?.gioco_attivo as keyof typeof SCHERMI_TV | null | undefined
  const SchermoGioco = gioco ? SCHERMI_TV[gioco] : undefined

  let contenuto
  if (proiezione) contenuto = null
  else if (SchermoGioco) contenuto = <SchermoGioco />
  else if (stato.vista === 'logo') contenuto = <SchermoLogo />
  else if (stato.vista === 'classifica') contenuto = <SchermoClassifica stato={stato} />
  else if (corrente?.tipo === 'brano') contenuto = <SchermoBrano corrente={corrente} stato={stato} />
  else if (stato.vista === 'testo') contenuto = <SchermoLogo />
  else contenuto = <SchermoClassifica stato={stato} />

  return (
    <div className={`tv ${cursore ? '' : 'senza-cursore'}`} onClick={() => ist.serveClic && motore.sbloccaAudio()}>
      {contenuto}
      {stato.media === 'estratto' && !SchermoGioco && <div className="tv-estratto">🎧 Ascolta bene...</div>}
      {ist.serveClic && (
        <div className="tv-sblocca">
          <p className="titolo-bangers">CLICCA QUI</p>
          <p className="marker">Il browser vuole un clic prima di far partire l'audio</p>
        </div>
      )}
      <div className="tv-spie" title="Realtime · server locale">
        <span className={ist.connesso ? 'ok' : 'ko'}>●</span>
        <span className={ist.serverOk ? 'ok' : 'ko'}>●</span>
      </div>
      {ist.avvisi.length > 0 && (
        <div className="tv-avvisi">
          {ist.avvisi.map((a, i) => <p key={i} className="errore">{a}</p>)}
        </div>
      )}
      {mostraAiuto && (
        <div className="tv-aiuto scheda" onClick={() => setMostraAiuto(false)}>
          <h2 className="sezione">Scorciatoie</h2>
          <p>Spazio play/pausa · ← → brano precedente/prossimo · ↑ ↓ volume · J/L −10/+10 s · S stop</p>
          <p>A vista automatica · T testo · C classifica · G logo · F schermo intero · H questo aiuto</p>
        </div>
      )}
    </div>
  )
}
