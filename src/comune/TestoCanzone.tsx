import type { CSSProperties, Ref } from 'react'

// Testo di una canzone, un verso per riga (white-space: pre-line). Lo usano la TV (SchermoBrano, che lo adatta allo
// schermo) e la pagina Live dei telefoni, anche dentro i testi cumulativi delle Dita.
// Punto unico per ritocchi comuni ai testi (es. le bestemmie subliminali del blocco E, solo sui telefoni).
export default function TestoCanzone({ testo, className, style, ref }: {
  testo: string
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLDivElement>
}) {
  const righe = testo.trim().split(/\r?\n/)
  return (
    <div className={['testo-canzone', className].filter(Boolean).join(' ')} style={style} ref={ref}>
      {righe.map((r, i) => <div key={i} className={r.trim() ? 'verso' : 'verso vuoto'}>{r.trim() || '\u00a0'}</div>)}
    </div>
  )
}
