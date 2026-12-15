import { useState } from 'react'
import { supabase } from '../comune/supabase'
import { useSerata } from '../comune/usaDati'

export default function PannelloVoto() {
  const serata = useSerata()
  const [errore, setErrore] = useState<string | null>(null)
  if (!serata) return <section className="pannello"><p>Carico...</p></section>

  const chiude = new Date(serata.voto_chiude_il)
  const aperto = serata.voto_aperto && chiude > new Date()

  async function aggiorna(campi: Record<string, unknown>) {
    const { error } = await supabase.from('serata').update(campi).eq('id', 1)
    setErrore(error ? error.message : null)
  }

  // datetime-local lavora in ora locale: si converte a ISO con il fuso del dispositivo.
  const locale = new Date(chiude.getTime() - chiude.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

  return (
    <section className="pannello">
      <h2 className="sezione">Voto della setlist</h2>
      <p>{aperto ? 'Aperto' : 'Chiuso'} · chiude {chiude.toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}</p>
      <div className="riga">
        <button className={aperto ? 'pericolo' : 'primario'} onClick={() => aggiorna({ voto_aperto: !serata.voto_aperto })}>
          {serata.voto_aperto ? 'Chiudi il voto ora' : 'Riapri il voto'}
        </button>
      </div>
      <label>
        Chiusura automatica
        <input type="datetime-local" defaultValue={locale}
          onBlur={(e) => e.target.value && aggiorna({ voto_chiude_il: new Date(e.target.value).toISOString() })} />
      </label>
      {errore && <p className="errore">{errore}</p>}
    </section>
  )
}
