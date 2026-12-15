import { useCallback, useMemo, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import { ARRIVI, BEVANDE, nomiBevande, type Presenza } from '../../comune/presenze'
import './presenze.css'

type Persona = { id: string; nome: string; soprannome: string | null }
type Riga = Persona & { presenza: Presenza | null }

// Chi viene, quando arriva e cosa beve: per la spesa. Si aggiorna in diretta quando qualcuno risponde.
export default function PannelloPresenze() {
  const [persone, setPersone] = useState<Persona[]>([])
  const [presenze, setPresenze] = useState<Presenza[]>([])

  const carica = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('profili').select('id, nome, soprannome').order('nome'),
      supabase.from('presenze').select('*'),
    ])
    setPersone((p.data as Persona[]) ?? [])
    setPresenze((r.data as Presenza[]) ?? [])
  }, [])
  useRicaricaSu(['presenze', 'profili'], carica)

  const righe: Riga[] = useMemo(() => {
    const perId = new Map(presenze.map((x) => [x.profilo_id, x]))
    return persone.map((p) => ({ ...p, presenza: perId.get(p.id) ?? null }))
  }, [persone, presenze])

  const vengono = righe.filter((r) => r.presenza?.partecipa)
  const nonVengono = righe.filter((r) => r.presenza && !r.presenza.partecipa)
  const mancano = righe.filter((r) => !r.presenza)

  const ordine = (r: Riga) => (r.presenza?.partecipa ? ARRIVI.findIndex((a) => a.id === r.presenza!.arrivo) : r.presenza ? 10 : 20)
  const ordinate = [...righe].sort((a, b) => ordine(a) - ordine(b) || a.nome.localeCompare(b.nome, 'it'))

  return (
    <section className="pannello pannello-largo presenze">
      <h2 className="sezione">Presenze anali</h2>

      <div className="presenze-numeri">
        <div className="numero si"><strong>{vengono.length}</strong>vengono</div>
        <div className="numero no"><strong>{nonVengono.length}</strong>non vengono</div>
        <div className="numero attesa"><strong>{mancano.length}</strong>non hanno risposto</div>
      </div>

      <div className="presenze-colonne">
        <div>
          <h3>Arrivi</h3>
          <ul className="conteggi">
            {ARRIVI.map((a) => (
              <li key={a.id}><span>{a.breve}</span><strong>{vengono.filter((r) => r.presenza!.arrivo === a.id).length}</strong></li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Da comprare (chi lo beve)</h3>
          <ul className="conteggi">
            {BEVANDE.map((b) => (
              <li key={b.id}><span>{b.etichetta}</span><strong>{vengono.filter((r) => r.presenza!.bevande.includes(b.id)).length}</strong></li>
            ))}
          </ul>
        </div>
      </div>

      {mancano.length > 0 && (
        <p className="nota">Mancano all’appello: {mancano.map((r) => r.nome).join(', ')}. Chi non si è ancora registrato nell’app non compare.</p>
      )}

      <table className="tabella-presenze">
        <thead>
          <tr><th>Chi</th><th>Viene</th><th>Arriva</th><th>Beve</th></tr>
        </thead>
        <tbody>
          {ordinate.map((r) => (
            <tr key={r.id} className={r.presenza ? (r.presenza.partecipa ? 'si' : 'no') : 'attesa'}>
              <td>{r.nome}{r.soprannome ? <small> “{r.soprannome}”</small> : null}</td>
              <td>{r.presenza ? (r.presenza.partecipa ? 'Sì' : 'No') : '?'}</td>
              <td>{r.presenza?.partecipa ? ARRIVI.find((a) => a.id === r.presenza!.arrivo)?.breve : ''}</td>
              <td>{r.presenza?.partecipa ? nomiBevande(r.presenza.bevande) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
