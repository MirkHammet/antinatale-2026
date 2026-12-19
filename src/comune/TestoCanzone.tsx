import { Fragment, type CSSProperties, type Ref } from 'react'
import { righeSubliminali, type Subliminale } from './subliminali'

// Testo di una canzone, un verso per riga (white-space: pre-line). Lo usano la TV (SchermoBrano, che lo adatta allo
// schermo) e la pagina Live dei telefoni, anche dentro i testi cumulativi delle Dita.
// Punto unico per ritocchi comuni ai testi (es. le bestemmie subliminali del blocco E, solo sui telefoni).
// `subliminale` (solo pagina Live dei telefoni): in qualche riga vuota compare una bestemmia quasi del colore dello
// sfondo, dentro l'altezza della riga vuota, così altezza e scorrimento del testo non cambiano. Nei testi senza righe
// vuote si aggiunge una riga sottile (alta come una riga vuota) tra due versi.
export default function TestoCanzone({ testo, className, style, ref, subliminale }: {
  testo: string
  subliminale?: Subliminale
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLDivElement>
}) {
  const righe = testo.trim().split(/\r?\n/)
  const nascoste = subliminale ? righeSubliminali(righe, subliminale) : null
  return (
    <div className={['testo-canzone', className].filter(Boolean).join(' ')} style={style} ref={ref}>
      {righe.map((r, i) => {
        const b = nascoste?.sostituisci.get(i)
        const d = nascoste?.dopo.get(i)
        const riga = b ? <Nascosta testo={b} /> : <div className={r.trim() ? 'verso' : 'verso vuoto'}>{r.trim() || '\u00a0'}</div>
        return d ? <Fragment key={i}>{riga}<Nascosta testo={d} /></Fragment> : <Fragment key={i}>{riga}</Fragment>
      })}
    </div>
  )
}

function Nascosta({ testo }: { testo: string }) {
  return <div className="verso vuoto subliminale"><span className={testo.length > 40 ? 'lunga' : undefined}>{testo}</span></div>
}
