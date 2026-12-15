import { useCallback, useState } from 'react'
import { supabase } from '../comune/supabase'
import { useSessione } from '../comune/sessione'
import { useRicaricaSu } from '../comune/usaDati'

type Persona = { id: string; nome: string; soprannome: string | null }
type Voce = { id: number; punti: number; gioco: string; motivo: string; creato_il: string; profili: { nome: string } | null }

// Punti a mano: esiti del picchiaduro e qualsiasi altra sfida della serata.
export default function PuntiManuali() {
  const { profilo } = useSessione()
  const [persone, setPersone] = useState<Persona[]>([])
  const [registro, setRegistro] = useState<Voce[]>([])
  const [chi, setChi] = useState('')
  const [punti, setPunti] = useState('10')
  const [gioco, setGioco] = useState<'picchiaduro' | 'manuale'>('picchiaduro')
  const [motivo, setMotivo] = useState('')
  const [errore, setErrore] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('profili').select('id, nome, soprannome').order('nome'),
      supabase.from('punti').select('id, punti, gioco, motivo, creato_il, profili!punti_profilo_id_fkey (nome)').order('creato_il', { ascending: false }).limit(15),
    ])
    setPersone((p.data as Persona[]) ?? [])
    setRegistro((r.data as unknown as Voce[]) ?? [])
  }, [])
  useRicaricaSu(['punti', 'profili'], carica)

  async function assegna(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('punti').insert({
      profilo_id: chi, punti: Number(punti), gioco, motivo: motivo.trim() || gioco, assegnato_da: profilo!.id,
    })
    setErrore(error ? error.message : null)
    if (!error) setMotivo('')
  }

  return (
    <section className="pannello">
      <h2 className="sezione">Punti a mano</h2>
      <form onSubmit={assegna} className="modulo-regia">
        <select value={chi} onChange={(e) => setChi(e.target.value)} required>
          <option value="">Chi?</option>
          {persone.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.soprannome ? ` (${p.soprannome})` : ''}</option>)}
        </select>
        <div className="riga">
          <input type="number" value={punti} onChange={(e) => setPunti(e.target.value)} required />
          <select value={gioco} onChange={(e) => setGioco(e.target.value as 'picchiaduro' | 'manuale')}>
            <option value="picchiaduro">Picchiaduro</option>
            <option value="manuale">Altro</option>
          </select>
        </div>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (es. vince il torneo)" />
        <button className="primario" disabled={!chi}>Assegna</button>
      </form>
      {errore && <p className="errore">{errore}</p>}
      <ul className="registro">
        {registro.map((v) => (
          <li key={v.id}>
            <span>{v.profili?.nome}: {v.punti > 0 ? '+' : ''}{v.punti} ({v.motivo})</span>
            <button className="secondario" onClick={() => supabase.from('punti').delete().eq('id', v.id)}>Annulla</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
