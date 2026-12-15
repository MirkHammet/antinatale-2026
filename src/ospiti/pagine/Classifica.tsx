import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import { urlFacce } from '../../comune/grafica'

type RigaBrano = { brano_id: string; punti: number; voti: number; ori: number; argenti: number; brani: { titolo: string; gruppo: string } | null }
type RigaGenerale = { profilo_id: string; nome: string; soprannome: string | null; foto_path: string | null; totale: number }

export default function Classifica() {
  const [vista, setVista] = useState<'brani' | 'generale'>('brani')
  return (
    <section>
      <div className="selettore">
        <button className={vista === 'brani' ? 'primario' : 'secondario'} onClick={() => setVista('brani')}>Setlist</button>
        <button className={vista === 'generale' ? 'primario' : 'secondario'} onClick={() => setVista('generale')}>Analità</button>
      </div>
      {vista === 'brani' ? <ClassificaBrani /> : <ClassificaGenerale />}
    </section>
  )
}

function ClassificaBrani() {
  const [righe, setRighe] = useState<RigaBrano[] | null>(null)
  const carica = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_brani')
      .select('brano_id, punti, voti, ori, argenti, brani (titolo, gruppo)')
      .gt('voti', 0)
      .order('punti', { ascending: false })
      .order('voti', { ascending: false })
      .limit(60)
    setRighe((data as unknown as RigaBrano[]) ?? [])
  }, [])
  useRicaricaSu(['classifica_brani'], carica)

  if (!righe) return <p className="vuoto">Carico...</p>
  if (!righe.length) return <p className="vuoto">Ancora nessun voto. Inizia tu!</p>
  return (
    <div>
      <h2 className="sezione">Classifica live della setlist</h2>
      {righe.map((r, i) => (
        <div key={r.brano_id} className={`riga-classifica podio-${i + 1}`}>
          <div className="pos">{i + 1}</div>
          <div>
            <div className="titolo">{r.brani?.titolo}</div>
            <div className="medaglie">{r.brani?.gruppo} · {r.voti} voti{r.ori ? ` · ${r.ori} oro` : ''}{r.argenti ? ` · ${r.argenti} argento` : ''}</div>
          </div>
          <div className="punti">{r.punti}</div>
        </div>
      ))}
    </div>
  )
}

function ClassificaGenerale() {
  const [righe, setRighe] = useState<RigaGenerale[] | null>(null)
  const [facce, setFacce] = useState<Record<string, string>>({})
  const carica = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_generale')
      .select('profilo_id, nome, soprannome, foto_path, totale')
      .order('totale', { ascending: false })
      .order('nome')
    const lista = (data as RigaGenerale[]) ?? []
    setRighe(lista)
    setFacce(await urlFacce(lista.map((r) => r.foto_path ?? '')))
  }, [])
  useRicaricaSu(['punti', 'profili'], carica)

  if (!righe) return <p className="vuoto">Carico...</p>
  return (
    <div>
      <h2 className="sezione">Classifica dell'Analità</h2>
      <p className="nota">Punti di tombola, quiz, ruota e sfide della serata. I primi 3 vincono i premi.</p>
      {righe.map((r, i) => {
        const foto = r.foto_path ? facce[r.foto_path] : undefined
        return (
          <div key={r.profilo_id} className={`riga-classifica con-faccia podio-${i + 1}`}>
            <div className="pos">{i + 1}</div>
            {foto ? <img className="faccina" src={foto} alt="" loading="lazy" /> : <div className="faccina vuota" aria-hidden="true">😈</div>}
            <div className="titolo">{r.soprannome ? `${r.nome} "${r.soprannome}"` : r.nome}</div>
            <div className="punti">{r.totale}</div>
          </div>
        )
      })}
    </div>
  )
}
