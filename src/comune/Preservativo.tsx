// Icone del voto: il preservativo chiuso nella bustina (da usare) e quello aperto (voto dato).
// Tre colori: bianco (normale, vale 1), argento (vale 3), oro (vale 5). SVG senza gradienti né id,
// così si può ripetere quante volte serve nella stessa pagina.

export type TipoPreservativo = 'bianco' | 'argento' | 'oro'

const COLORI: Record<TipoPreservativo, { chiaro: string; pieno: string; scuro: string }> = {
  bianco: { chiaro: '#ffffff', pieno: '#ffffff', scuro: '#b9c2ce' },
  argento: { chiaro: '#e3e8ef', pieno: '#a9b4c3', scuro: '#566275' },
  oro: { chiaro: '#fff1a8', pieno: '#f5c542', scuro: '#a8770a' },
}

// Bordo seghettato della bustina, calcolato una volta sola.
const BORDO_BUSTINA = (() => {
  const min = 3
  const max = 37
  const denti = 9
  const passo = (max - min) / denti
  const p: string[] = []
  const lato = (punto: (t: number, dentro: boolean) => [number, number]) => {
    for (let i = 0; i < denti; i++) {
      p.push(punto(i * passo, false).join(','), punto(i * passo + passo / 2, true).join(','))
    }
  }
  lato((t, d) => [min + t, d ? min + 1.6 : min])
  lato((t, d) => [d ? max - 1.6 : max, min + t])
  lato((t, d) => [max - t, d ? max - 1.6 : max])
  lato((t, d) => [d ? min + 1.6 : min, max - t])
  return `M${p.join(' L')} Z`
})()

type Props = {
  tipo: TipoPreservativo
  aperto?: boolean
  dimensione?: number
  spento?: boolean
  className?: string
}

export default function Preservativo({ tipo, aperto = false, dimensione = 30, spento = false, className }: Props) {
  const c = COLORI[tipo]
  return (
    <svg
      viewBox="0 0 40 40"
      width={dimensione}
      height={dimensione}
      aria-hidden="true"
      className={className}
      style={spento ? { opacity: 0.28, filter: 'grayscale(0.6)' } : undefined}
    >
      {aperto ? (
        <g transform="rotate(-14 20 21)" stroke="#111" strokeLinejoin="round">
          {/* serbatoio in punta */}
          <ellipse cx="20" cy="5.6" rx="2.7" ry="3.1" fill={c.pieno} strokeWidth="1.6" />
          {/* corpo */}
          <path d="M13.5 33.5 L13.5 15 Q13.5 8.4 20 8.4 Q26.5 8.4 26.5 15 L26.5 33.5 Z" fill={c.pieno} strokeWidth="1.8" />
          {/* riflesso */}
          <path d="M16.4 30 L16.4 15.5 Q16.4 11.6 19.2 11" fill="none" stroke={c.chiaro} strokeWidth="2" strokeLinecap="round" />
          {/* anello arrotolato alla base */}
          <ellipse cx="20" cy="34" rx="9" ry="3.2" fill={c.scuro} strokeWidth="1.8" />
          <ellipse cx="20" cy="33.4" rx="6.2" ry="1.4" fill="none" stroke={c.chiaro} strokeWidth="0.9" />
        </g>
      ) : (
        <g stroke="#111" strokeLinejoin="round">
          {/* bustina seghettata */}
          <path d={BORDO_BUSTINA} fill={c.pieno} strokeWidth="1.5" />
          <rect x="7.5" y="7.5" width="25" height="25" rx="3" fill={c.chiaro} stroke={c.scuro} strokeWidth="1" />
          {/* anello in rilievo del preservativo arrotolato */}
          <circle cx="20" cy="20" r="8.2" fill={c.pieno} stroke={c.scuro} strokeWidth="2.4" />
          <circle cx="20" cy="20" r="4.6" fill="none" stroke={c.scuro} strokeWidth="0.9" opacity="0.7" />
          {/* riflesso */}
          <path d="M10 15 L15 10" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
        </g>
      )}
    </svg>
  )
}
