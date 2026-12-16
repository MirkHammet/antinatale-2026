import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// Installazione della web app sul telefono.
// Android/Chrome: teniamo da parte l'evento beforeinstallprompt (così non compare la barretta che sparisce
// dopo pochi secondi) e lo lanciamo dal nostro tasto. iPhone: Safari non ha un'installazione da codice,
// quindi il tasto mostra i passaggi. Nell'app installata il tasto non c'è.

type EventoInstallazione = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let rinviato: EventoInstallazione | null = null
let appenaInstallata = false
const ascoltatori = new Set<() => void>()
const avvisa = () => ascoltatori.forEach((a) => a())

// Registrati al caricamento del modulo, prima del primo disegno: l'evento può arrivare molto presto.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  rinviato = e as EventoInstallazione
  avvisa()
})
window.addEventListener('appinstalled', () => {
  rinviato = null
  appenaInstallata = true
  avvisa()
})

const iscrivi = (a: () => void) => {
  ascoltatori.add(a)
  return () => ascoltatori.delete(a)
}

export function inApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function sistema(): 'ios' | 'android' | 'altro' {
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'altro'
}

type Stato = { mostra: boolean; diretta: boolean; sistema: 'ios' | 'android' | 'altro' }

export function useInstallazione(): Stato & { installa: () => Promise<void>; istruzioni: boolean; chiudiIstruzioni: () => void } {
  useSyncExternalStore(iscrivi, () => `${!!rinviato}-${appenaInstallata}`)
  const [giaInstallata, setGiaInstallata] = useState(false)
  const [istruzioni, setIstruzioni] = useState(false)
  const s = sistema()

  // Su Android chiediamo a Chrome se l'app è già installata (manifest: related_applications).
  useEffect(() => {
    const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }
    nav.getInstalledRelatedApps?.().then((app) => setGiaInstallata(app.length > 0)).catch(() => undefined)
  }, [])

  const diretta = !!rinviato
  const mostra = !inApp() && !appenaInstallata && (diretta || (!giaInstallata && s !== 'altro'))

  async function installa() {
    if (rinviato) {
      const evento = rinviato
      await evento.prompt()
      const { outcome } = await evento.userChoice
      if (outcome === 'accepted') appenaInstallata = true
      rinviato = null // l'evento si usa una volta sola; Chrome ne manda un altro se serve
      avvisa()
    } else {
      setIstruzioni(true)
    }
  }

  return { mostra, diretta, sistema: s, installa, istruzioni, chiudiIstruzioni: () => setIstruzioni(false) }
}

const CHIAVE_NASCOSTA = 'antinatale-2026-installa-nascosto'

// Striscia in cima alle schede; si può nascondere (il tasto resta nel profilo).
export function StrisciaInstalla() {
  const inst = useInstallazione()
  const [nascosta, setNascosta] = useState(() => localStorage.getItem(CHIAVE_NASCOSTA) === '1')
  if (!inst.mostra || nascosta) return null
  return (
    <div className="striscia-installa">
      <span className="icona-app" aria-hidden="true" />
      <span className="testo">Metti l’Antinatale tra le app del telefono</span>
      <button className="primario piccolo" onClick={inst.installa}>Installa</button>
      <button
        className="chiudi-striscia"
        aria-label="Nascondi"
        onClick={() => {
          localStorage.setItem(CHIAVE_NASCOSTA, '1')
          setNascosta(true)
        }}
      >
        ✕
      </button>
      {inst.istruzioni && <Istruzioni sistema={inst.sistema} chiudi={inst.chiudiIstruzioni} />}
    </div>
  )
}

// Tasto grande per il profilo.
export function TastoInstalla() {
  const inst = useInstallazione()
  if (!inst.mostra) return null
  return (
    <>
      <button type="button" className="secondario tasto-installa" onClick={inst.installa}>
        <span className="icona-app" aria-hidden="true" /> Installa l’app sul telefono
      </button>
      {inst.istruzioni && <Istruzioni sistema={inst.sistema} chiudi={inst.chiudiIstruzioni} />}
    </>
  )
}

function Istruzioni({ sistema, chiudi }: { sistema: 'ios' | 'android' | 'altro'; chiudi: () => void }) {
  return createPortal(
    <div className="foglio-presenza" role="dialog" aria-modal="true" aria-labelledby="titolo-installa" onClick={chiudi}>
      <div className="foglio-contenuto" onClick={(e) => e.stopPropagation()}>
        <button className="chiudi-foglio" onClick={chiudi} aria-label="Chiudi">✕</button>
        <h2 id="titolo-installa" className="titolo-bangers">Installa l’app</h2>
        {sistema === 'ios' ? (
          <ol className="passi-installa">
            <li>Apri questa pagina in <strong>Safari</strong>.</li>
            <li>Tocca il tasto <strong>Condividi</strong> <span className="simbolo">⬆︎</span> (il quadrato con la freccia in su, in basso o in alto a destra).</li>
            <li>Scorri e scegli <strong>Aggiungi alla schermata Home</strong>.</li>
            <li>Tocca <strong>Aggiungi</strong>: sulla Home compare il cazzo alato.</li>
          </ol>
        ) : (
          <ol className="passi-installa">
            <li>In Chrome tocca il menu <strong>⋮</strong> in alto a destra.</li>
            <li>Scegli <strong>Installa app</strong> (o <strong>Aggiungi a schermata Home</strong>).</li>
            <li>Conferma: sulla Home compare il cazzo alato.</li>
          </ol>
        )}
        <p className="nota">Nell’app installata, se te lo chiede, rientri con lo stesso nome e la stessa password.</p>
        <button className="primario" onClick={chiudi}>Ho capito</button>
      </div>
    </div>,
    document.body,
  )
}
