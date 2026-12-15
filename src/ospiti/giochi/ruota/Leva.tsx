import { useRef, useState } from 'react'

// Leva da slot machine a forma di pene (con cappellino da Babbo Natale): si tira giù col dito.
// Oltre l'80% della corsa, al rilascio, parte il giro; la velocità del gesto è la "forza".
const MAX = 90 // gradi di rotazione a fine corsa

// Schizzi dal pomello mentre la leva molleggia: direzione (in unità del disegno) e ritardo.
const SCHIZZI = [
  { dx: -70, dy: -120, r: 0 }, { dx: 40, dy: -150, r: 0.08 }, { dx: 100, dy: -90, r: 0.16 },
  { dx: -20, dy: -170, r: 0.24 }, { dx: 75, dy: -160, r: 0.32 }, { dx: -100, dy: -70, r: 0.4 },
  { dx: 10, dy: -130, r: 0.48 }, { dx: -55, dy: -165, r: 0.56 }, { dx: 120, dy: -130, r: 0.64 },
]

// molla: dopo il tiro la leva oscilla su e giù schizzando, finché l'esito non è arrivato.
export default function Leva({ attiva, molla = false, onTira }: { attiva: boolean; molla?: boolean; onTira: (forza: number) => void }) {
  const [angolo, setAngolo] = useState(0)
  const [ritorno, setRitorno] = useState(false)
  const traccia = useRef<{ y: number; t: number; altezza: number; campioni: { a: number; t: number }[] } | null>(null)

  function giu(e: React.PointerEvent<HTMLDivElement>) {
    if (!attiva) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const altezza = e.currentTarget.getBoundingClientRect().height
    traccia.current = { y: e.clientY, t: performance.now(), altezza, campioni: [] }
    setRitorno(false)
  }

  function muovi(e: React.PointerEvent<HTMLDivElement>) {
    const tr = traccia.current
    if (!tr) return
    const frazione = Math.min(Math.max((e.clientY - tr.y) / (tr.altezza * 0.55), 0), 1)
    const a = frazione * MAX
    tr.campioni.push({ a, t: performance.now() })
    if (tr.campioni.length > 6) tr.campioni.shift()
    setAngolo(a)
  }

  function su() {
    const tr = traccia.current
    traccia.current = null
    if (!tr) return
    const finale = angolo
    setRitorno(true)
    setAngolo(0)
    if (finale >= MAX * 0.8) {
      // gradi al millisecondo negli ultimi campioni → forza tra 0 e 1
      const c = tr.campioni
      const v = c.length > 1 ? (c[c.length - 1].a - c[0].a) / Math.max(c[c.length - 1].t - c[0].t, 1) : 0.2
      const forza = Math.min(Math.max(v / 0.6, 0), 1)
      navigator.vibrate?.(120)
      onTira(forza)
    }
  }

  return (
    <div className={`leva ${molla ? 'molla' : attiva ? '' : 'spenta'}`} onPointerDown={giu} onPointerMove={muovi} onPointerUp={su} onPointerCancel={su}>
      <svg viewBox="100 -30 420 450" aria-label="Leva: tirala giù">
        {/* base */}
        <path d="M110 410 L130 360 L270 360 L290 410 Z" fill="#13285a" stroke="#000" strokeWidth="5" strokeLinejoin="round" />
        <g transform={`rotate(${angolo} 200 330)`} className={molla ? 'leva-molla' : ''}
          style={{ transition: ritorno ? 'transform 0.45s cubic-bezier(0.3, 1.8, 0.5, 1)' : 'none' }}>
          {molla && SCHIZZI.map((s, i) => (
            <ellipse key={i} cx="200" cy="44" rx="10" ry="15" className="leva-schizzo"
              style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, animationDelay: `${s.r}s` } as React.CSSProperties} />
          ))}
          {/* palle */}
          <ellipse cx="172" cy="345" rx="34" ry="30" fill="#f2a5a0" stroke="#000" strokeWidth="5" />
          <ellipse cx="228" cy="345" rx="34" ry="30" fill="#f2a5a0" stroke="#000" strokeWidth="5" />
          {/* asta */}
          <rect x="172" y="90" width="56" height="250" rx="28" fill="#f7b8b2" stroke="#000" strokeWidth="5" />
          <path d="M186 140 Q190 220 186 300" stroke="#d98a85" strokeWidth="5" fill="none" strokeLinecap="round" />
          {/* glande */}
          <path d="M166 118 Q166 52 200 46 Q234 52 234 118 Q200 132 166 118 Z" fill="#e8807c" stroke="#000" strokeWidth="5" />
          <path d="M200 50 L200 66" stroke="#000" strokeWidth="4" strokeLinecap="round" />
          {/* cappellino */}
          <path d="M168 66 Q190 -6 252 6 Q222 22 232 66 Z" fill="#e0201b" stroke="#000" strokeWidth="5" strokeLinejoin="round" />
          <circle cx="254" cy="8" r="14" fill="#fff" stroke="#000" strokeWidth="4" />
          <rect x="160" y="58" width="80" height="18" rx="9" fill="#fff" stroke="#000" strokeWidth="4" />
        </g>
        {/* perno */}
        <circle cx="200" cy="330" r="14" fill="#f5c542" stroke="#000" strokeWidth="4" />
        <text x="330" y="170" textAnchor="middle" className="leva-freccia">⤵</text>
      </svg>
      <p className="marker">{attiva ? 'Tira giù fino in fondo!' : molla ? 'Presa! Sta venendo...' : ''}</p>
    </div>
  )
}
