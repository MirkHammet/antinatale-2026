// Grafici SVG fatti a mano per la dashboard (niente librerie): torta e barre orizzontali.
// Colori: palette del tema (oro, rosso, blu notte) più qualche tinta "aziendale" storpiata.
export const COLORI = ['#f5c542', '#e0201b', '#4a8fe7', '#2fa84f', '#ff8c1a', '#c9d3e0', '#9b59b6']

export type Voce = { nome: string; n: number }

export function Torta({ voci, dimensione = 46 }: { voci: Voce[]; dimensione?: number }) {
  const totale = voci.reduce((s, v) => s + v.n, 0) || 1
  let angolo = -Math.PI / 2
  const r = 100
  return (
    <div className="graf-torta">
      <svg viewBox="-110 -110 220 220" style={{ height: `${dimensione}vh` }} role="img">
        {voci.map((v, i) => {
          const fetta = (v.n / totale) * Math.PI * 2
          const a0 = angolo
          const a1 = angolo + fetta
          angolo = a1
          const colore = COLORI[i % COLORI.length]
          if (fetta >= Math.PI * 2 - 1e-6) return <circle key={v.nome} r={r} fill={colore} stroke="#000" strokeWidth={2} />
          const grande = fetta > Math.PI ? 1 : 0
          const d = `M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 ${grande} 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`
          const am = (a0 + a1) / 2
          return (
            <g key={v.nome}>
              <path d={d} fill={colore} stroke="#000" strokeWidth={2} />
              {v.n / totale >= 0.07 && (
                <text x={62 * Math.cos(am)} y={62 * Math.sin(am)} textAnchor="middle" dominantBaseline="central"
                  className="graf-etichetta-fetta">{Math.round((v.n / totale) * 100)}%</text>
              )}
            </g>
          )
        })}
      </svg>
      <ul className="graf-legenda">
        {voci.map((v, i) => (
          <li key={v.nome}><span style={{ background: COLORI[i % COLORI.length] }} />{v.nome} <b>{v.n}</b></li>
        ))}
      </ul>
    </div>
  )
}

// Barre orizzontali; con log=true la scala è logaritmica (per gli anni di odio, da 23 a 9999).
export function Barre({ voci, log = false, unita = '', evidenzia }: { voci: Voce[]; log?: boolean; unita?: string; evidenzia?: (v: Voce) => boolean }) {
  const f = (x: number) => (log ? Math.log10(Math.max(1, x)) : x)
  const max = Math.max(1, ...voci.map((v) => f(v.n)))
  return (
    <ul className="graf-barre">
      {voci.map((v, i) => (
        <li key={`${v.nome}-${i}`}>
          <span className="graf-barre-nome">{v.nome}</span>
          <span className="graf-barre-traccia">
            <span className="graf-barre-valore" style={{ width: `${Math.max(2, (f(v.n) / max) * 100)}%`, background: evidenzia?.(v) ? COLORI[1] : COLORI[0] }} />
          </span>
          <b className="graf-barre-numero">{v.n.toLocaleString('it-IT')}{unita}</b>
        </li>
      ))}
    </ul>
  )
}
