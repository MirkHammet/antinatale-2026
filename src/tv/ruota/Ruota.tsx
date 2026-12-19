import { useEffect, useRef } from 'react'
import type { Giro, Spicchio } from '../../comune/ruota'
import { DURATA_GIRO_MS } from '../../comune/ruota'

// Ruota disegnata in SVG: spicchi in senso orario dall'alto, lancetta fissa in alto.
// Quando arriva un giro nuovo gira (animazione in JS, con il tic degli spicchi) fino allo spicchio deciso dal database.

const R = 500
// Testa del Mentulatore (l'icona dell'app), dal bucket pubblico "icone": niente immagini nel repository.
const MENTULATORE = 'https://ndttyxncyucmqmplwlwb.supabase.co/storage/v1/object/public/icone/mentulatore-512.png'

function punto(angoloGradi: number, raggio: number): [number, number] {
  const a = ((angoloGradi - 90) * Math.PI) / 180
  return [R + raggio * Math.cos(a), R + raggio * Math.sin(a)]
}

// Scarto deterministico dentro lo spicchio, uguale su tutti gli schermi per lo stesso giro.
function scarto(id: number): number {
  const x = Math.sin(id * 12.9898) * 43758.5453
  return (x - Math.floor(x)) * 0.7 - 0.35
}

export function angoloPerGiro(spicchi: Spicchio[], giro: Giro): number {
  const i = Math.max(0, spicchi.findIndex((s) => s.id === giro.spicchio_id))
  const a = 360 / spicchi.length
  return -((i + 0.5 + scarto(giro.id)) * a)
}

// Testo scuro sugli spicchi chiari (piatto bianco, rosa), bianco bordato sugli altri.
function coloreChiaro(hex: string): boolean {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return false
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

const facile = (t: number) => 1 - Math.pow(1 - t, 4)

let audio: AudioContext | null = null
function tic() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.type = 'square'
    o.frequency.value = 1400
    g.gain.setValueAtTime(0.08, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.04)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.05)
  } catch {
    // niente audio: pazienza
  }
}

export default function Ruota({ spicchi, giro, anima, immagini = {} }:
  { spicchi: Spicchio[]; giro: Giro | null; anima: boolean; immagini?: Record<number, string> }) {
  const gruppo = useRef<SVGGElement>(null)
  const angolo = useRef(0)
  const giroMostrato = useRef<number | null>(null)
  const raf = useRef(0)
  const n = spicchi.length || 1
  const a = 360 / n

  useEffect(() => {
    if (!giro || !spicchi.length || giro.id === giroMostrato.current) return
    giroMostrato.current = giro.id
    const base = angoloPerGiro(spicchi, giro)
    const imposta = (deg: number) => {
      angolo.current = deg
      gruppo.current?.setAttribute('transform', `rotate(${deg} ${R} ${R})`)
    }
    if (!anima) {
      imposta(base)
      return
    }
    // da dove si trova ora, 5-9 giri completi (più forte la leva, più giri), fino allo spicchio giusto
    const partenza = angolo.current
    const giri = 5 + Math.round((giro.forza ?? 0.5) * 4)
    let arrivo = base + 360 * Math.ceil((partenza - base) / 360) + 360 * giri
    if (arrivo - partenza < 360 * 5) arrivo += 360
    const inizio = performance.now()
    let ultimoSpicchio = Math.floor(partenza / a)
    cancelAnimationFrame(raf.current)
    const passo = (ora: number) => {
      const t = Math.min((ora - inizio) / (DURATA_GIRO_MS - 400), 1)
      const deg = partenza + (arrivo - partenza) * facile(t)
      imposta(deg)
      const s = Math.floor(deg / a)
      if (s !== ultimoSpicchio) {
        ultimoSpicchio = s
        tic()
      }
      if (t < 1) raf.current = requestAnimationFrame(passo)
    }
    raf.current = requestAnimationFrame(passo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giro?.id, spicchi.length, anima])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  return (
    <svg viewBox={`-20 -60 ${2 * R + 40} ${2 * R + 80}`} className="ruota-svg" role="img" aria-label="Rota del Porcoddio">
      <defs>
        <radialGradient id="ruota-luce" cx="50%" cy="50%" r="50%">
          <stop offset="70%" stopColor="rgba(0,0,0,0)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.35)" />
        </radialGradient>
        <clipPath id="ruota-centro">
          <circle cx={R} cy={R} r="120" />
        </clipPath>
      </defs>
      <circle cx={R} cy={R} r={R + 14} fill="#000" />
      <circle cx={R} cy={R} r={R + 8} fill="#b8860b" />
      <g ref={gruppo}>
        {spicchi.map((s, i) => {
          const [x1, y1] = punto(i * a, R)
          const [x2, y2] = punto((i + 1) * a, R)
          const foto = s.premioId ? immagini[s.id] : undefined
          // con la statuina in palio: foto verso il bordo, scritta piccola verso il centro
          const [tx, ty] = punto((i + 0.5) * a, foto ? R * 0.4 : R * 0.62)
          const [fx, fy] = punto((i + 0.5) * a, R * 0.71)
          const lato = 190
          const chiaro = coloreChiaro(s.colore)
          return (
            <g key={s.id}>
              <path d={`M${R},${R} L${x1},${y1} A${R},${R} 0 0 1 ${x2},${y2} Z`} fill={s.colore} stroke="#000" strokeWidth="5" />
              <text x={tx} y={ty} transform={`rotate(${(i + 0.5) * a - 90} ${tx} ${ty})`}
                textAnchor="middle" dominantBaseline="central" className="ruota-etichetta"
                fill={chiaro ? '#111' : '#fff'} stroke={chiaro ? 'none' : '#000'} strokeWidth="3" paintOrder="stroke"
                fontSize={foto ? 38 : s.etichetta.length > 6 ? 54 : 86}>
                {s.etichetta}
              </text>
              {foto && (
                <image href={foto} x={fx - lato / 2} y={fy - lato / 2} width={lato} height={lato}
                  transform={`rotate(${(i + 0.5) * a} ${fx} ${fy})`} preserveAspectRatio="xMidYMid meet" />
              )}
            </g>
          )
        })}
        {spicchi.map((_, i) => {
          const [x, y] = punto(i * a, R - 18)
          return <circle key={i} cx={x} cy={y} r="11" fill="#ffe066" stroke="#000" strokeWidth="3" />
        })}
      </g>
      <circle cx={R} cy={R} r={R} fill="url(#ruota-luce)" pointerEvents="none" />
      <circle cx={R} cy={R} r="124" fill="#0b1a3a" />
      <image href={MENTULATORE} x={R - 120} y={R - 120} width="240" height="240" clipPath="url(#ruota-centro)" />
      <circle cx={R} cy={R} r="122" fill="none" stroke="#000" strokeWidth="8" />
      <circle cx={R} cy={R} r="130" fill="none" stroke="#b8860b" strokeWidth="6" />
      {/* lancetta */}
      <path d={`M${R - 44},-50 L${R + 44},-50 L${R},70 Z`} fill="#e0201b" stroke="#000" strokeWidth="7" strokeLinejoin="round" />
    </svg>
  )
}
