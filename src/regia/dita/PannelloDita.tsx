import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import { NUMERO_DITA } from '../../comune/versioni'
import { useComando } from '../player/usaPlayer'
import { useDitaStato } from './usaDita'
import type { DitaStato } from '../../comune/tipi'

const MODI_RECAP: { id: DitaStato['recap']; nome: string; spiega: string }[] = [
  { id: 'chiedi', nome: 'Chiedi', spiega: 'a ogni intervallo compare il pop-up Sì/No per 10 s (senza risposta: niente recap)' },
  { id: 'sempre', nome: 'Sempre', spiega: 'a ogni intervallo parte il recap dal Dito 1 al nuovo, senza chiedere' },
  { id: 'mai', nome: 'Mai', spiega: 'a ogni intervallo parte solo il nuovo Dito, senza chiedere' },
]

// Scheda "Dita": i 14 Dito dei San Culamo negli intervalli della scaletta principale.
export default function PannelloDita() {
  const dita = useDitaStato()
  const { invia, errore: erroreComando } = useComando()
  const [rimasti, setRimasti] = useState(0)
  const [errore, setErrore] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const { count } = await supabase.from('scaletta').select('id', { count: 'exact', head: true })
      .eq('tipo', 'dita').eq('lista', 'principale').is('suonato_il', null)
    setRimasti(count ?? 0)
  }, [])
  useRicaricaSu(['scaletta'], carica)

  async function aggiorna(campi: { prossimo?: number; recap?: DitaStato['recap'] }) {
    const { error } = await supabase.from('dita_stato').update(campi).eq('id', 1)
    setErrore(error?.message ?? null)
  }

  if (!dita) return <section className="pannello"><p className="nota">Carico...</p></section>
  const ultimo = dita.prossimo - 1
  const finite = dita.prossimo > NUMERO_DITA
  return (
    <>
      <section className="pannello">
        <h2 className="sezione">🖕 Dita dei San Culamo</h2>
        <ul className="registro">
          <li><span>Ultimo suonato</span><strong>{ultimo ? `Dito ${ultimo}` : 'nessuno'}</strong></li>
          <li><span>Prossimo</span><strong>{finite ? 'finite!' : `Dito ${dita.prossimo}`}</strong></li>
          <li><span>Intervalli Dita rimasti nella scaletta</span><strong>{rimasti}</strong></li>
        </ul>
        <div className="riga a-capo">
          <span>Recap negli intervalli:</span>
          {MODI_RECAP.map((m) => (
            <button key={m.id} className={dita.recap === m.id ? 'primario' : 'secondario'} onClick={() => aggiorna({ recap: m.id })}>{m.nome}</button>
          ))}
        </div>
        <p className="nota">{MODI_RECAP.find((m) => m.id === dita.recap)?.nome}: {MODI_RECAP.find((m) => m.id === dita.recap)?.spiega}.</p>
      </section>

      <section className="pannello">
        <h2 className="sezione">Adesso</h2>
        <div className="riga a-capo">
          <button className="primario" disabled={finite} onClick={() => invia('dita', { recap: false, avanza: true })}>
            ▶ Fai partire il Dito {finite ? '' : dita.prossimo}
          </button>
          <button className="primario" disabled={finite} onClick={() => invia('dita', { recap: true, avanza: true })}>
            ▶ Recap fino al Dito {finite ? NUMERO_DITA : dita.prossimo}
          </button>
          <button className="secondario" disabled={ultimo < 1} onClick={() => invia('dita', { recap: true, avanza: false })}>
            ↺ Solo recap (fino al {ultimo || '–'})
          </button>
        </div>
        <p className="nota">I primi due fanno avanzare le Dita: il prossimo intervallo della scaletta suonerà il Dito successivo. "Solo recap" non avanza.</p>
      </section>

      <section className="pannello">
        <h2 className="sezione">Cambia il prossimo Dito</h2>
        <div className="riga a-capo">
          {Array.from({ length: NUMERO_DITA }, (_, i) => i + 1).map((n) => (
            <button key={n} className={dita.prossimo === n ? 'primario' : 'secondario'} onClick={() => aggiorna({ prossimo: n })}>{n}</button>
          ))}
          <button className={finite ? 'primario' : 'secondario'} onClick={() => aggiorna({ prossimo: NUMERO_DITA + 1 })}>Finite</button>
        </div>
        {(errore || erroreComando) && <p className="errore">{errore ?? erroreComando}</p>}
      </section>
    </>
  )
}
