import { useEffect, useRef, useState } from 'react'
import { urlGrafica } from '../../comune/grafica'
import { FOTO_ULTIMA_CENA, useSpettacolo } from '../../comune/spettacoli'
import './spettacoli.css'

// Suono di otturatore generato al volo (WebAudio, nessun file): due scatti di rumore filtrato.
function suonaOtturatore() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const durata = 0.25
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * durata), ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const scatto = (quando: number, volume: number, freq: number) => {
      const src = ctx.createBufferSource()
      src.buffer = buf
      const filtro = ctx.createBiquadFilter()
      filtro.type = 'bandpass'
      filtro.frequency.value = freq
      filtro.Q.value = 0.8
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, quando)
      g.gain.linearRampToValueAtTime(volume, quando + 0.004)
      g.gain.exponentialRampToValueAtTime(0.001, quando + 0.09)
      src.connect(filtro).connect(g).connect(ctx.destination)
      src.start(quando)
      src.stop(quando + durata)
    }
    const t = ctx.currentTime + 0.02
    scatto(t, 0.9, 3200)
    scatto(t + 0.11, 0.6, 1800)
    window.setTimeout(() => ctx.close(), 1000)
  } catch {
    /* senza audio la foto si fa lo stesso */
  }
}

type Vista = 'posa' | 'flash' | 'foto'

// Foto ricordo (serata.gioco_attivo = 'ultima_cena'). dati.fase = 'posa' (con dati.conto secondi opzionali,
// contati dalla TV da quando riceve il comando) oppure 'scatto' (flash, otturatore e poi la foto).
export default function SchermoUltimaCena() {
  const sp = useSpettacolo()
  const [url, setUrl] = useState<string | null>(null)
  const [vista, setVista] = useState<Vista>('posa')
  const [conto, setConto] = useState<number | null>(null)
  const ultimo = useRef<string | null>(null)

  const fase = (sp?.dati.fase as string | undefined) ?? 'posa'
  const immagine = (sp?.dati.immagine as string | undefined) || FOTO_ULTIMA_CENA
  const secondi = Number(sp?.dati.conto ?? 0)

  useEffect(() => {
    urlGrafica(immagine).then(setUrl)
  }, [immagine])

  // Ogni comando nuovo della regia (aggiornato_il cambia) riparte da capo.
  useEffect(() => {
    if (!sp || ultimo.current === sp.aggiornato_il) return
    ultimo.current = sp.aggiornato_il
    const timer: number[] = []
    const scatta = () => {
      suonaOtturatore()
      setVista('flash')
      timer.push(window.setTimeout(() => setVista('foto'), 700))
    }
    if (fase === 'scatto') {
      setConto(null)
      scatta()
    } else {
      setVista('posa')
      if (secondi > 0) {
        setConto(secondi)
        for (let i = 1; i <= secondi; i++) {
          timer.push(window.setTimeout(() => {
            const resto = secondi - i
            setConto(resto > 0 ? resto : null)
            if (resto === 0) scatta()
          }, i * 1000))
        }
      } else setConto(null)
    }
    return () => timer.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp?.aggiornato_il])

  return (
    <div className="tv-spett tv-cena">
      {vista === 'posa' && (
        <div className="tv-cena-posa">
          <p className="marker tv-spett-sopra">📸 Foto ricordo · Antinatale 2026</p>
          <h1 className="titolo-bangers tv-cena-titolo">TUTTI IN POSA PER LA FOTO RICORDO!</h1>
          <p className="anton tv-spett-sotto">Sorridete, peccatori</p>
          {conto != null && <div className="titolo-bangers tv-cena-conto" key={conto}>{conto}</div>}
        </div>
      )}
      {url && <img className={`tv-cena-foto ${vista === 'posa' ? '' : 'visibile'}`} src={url} alt="L'Ultima Cena dell'Antinatale 2026" />}
      {vista !== 'posa' && !url && <p className="marker tv-cena-manca">La foto non si trova nel bucket grafica ({immagine}).</p>}
      {vista === 'flash' && <div className="tv-cena-flash" />}
    </div>
  )
}
