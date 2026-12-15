import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import { urlFacce } from '../../comune/grafica'
import Preservativo from '../../comune/Preservativo'
import type { Peso } from '../../comune/tipi'

type RigaBrano = { brano_id: string; punti: number; voti: number; ori: number; argenti: number; brani: { titolo: string; gruppo: string } | null }
type VotoBrano = { palese: boolean; profilo_id: string | null; nome: string | null; soprannome: string | null; foto_path: string | null; peso: Peso; quanti: number }
const TIPO = { 1: 'bianco', 3: 'argento', 5: 'oro' } as const
const NOME_PESO = { 1: ['normale', 'normali'], 3: ['argento', 'argento'], 5: ['oro', 'oro'] } as const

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
  const [aperto, setAperto] = useState<string | null>(null)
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
      <p className="nota">Tocca un brano per vedere chi l’ha votato.</p>
      {righe.map((r, i) => (
        <div key={r.brano_id} className={`blocco-brano ${aperto === r.brano_id ? 'aperto' : ''}`}>
          <button
            className={`riga-classifica riga-tocco podio-${i + 1}`}
            aria-expanded={aperto === r.brano_id}
            onClick={() => setAperto(aperto === r.brano_id ? null : r.brano_id)}
          >
            <div className="pos">{i + 1}</div>
            <div>
              <div className="titolo">{r.brani?.titolo}</div>
              <div className="medaglie">{r.brani?.gruppo} · {r.voti} voti{r.ori ? ` · ${r.ori} oro` : ''}{r.argenti ? ` · ${r.argenti} argento` : ''}</div>
            </div>
            <div className="punti">{r.punti}</div>
          </button>
          {aperto === r.brano_id && <DettaglioVoti branoId={r.brano_id} versione={`${r.punti}-${r.voti}`} />}
        </div>
      ))}
    </div>
  )
}

// Chi ha votato un brano: i palesi con faccia e preservativo, i segreti solo come conteggio.
function DettaglioVoti({ branoId, versione }: { branoId: string; versione: string }) {
  const [voti, setVoti] = useState<VotoBrano[] | null>(null)
  const [facce, setFacce] = useState<Record<string, string>>({})
  useEffect(() => {
    let vivo = true
    supabase.rpc('voti_brano', { p_brano: branoId }).then(async ({ data }) => {
      const lista = (data as VotoBrano[]) ?? []
      const f = await urlFacce(lista.map((v) => v.foto_path ?? ''))
      if (vivo) {
        setVoti(lista)
        setFacce(f)
      }
    })
    return () => {
      vivo = false
    }
  }, [branoId, versione])

  if (!voti) return <div className="dettaglio-voti"><p className="nota">Carico...</p></div>
  const palesi = voti.filter((v) => v.palese)
  const segreti = voti.filter((v) => !v.palese)
  const totaleSegreti = segreti.reduce((n, v) => n + v.quanti, 0)
  return (
    <div className="dettaglio-voti">
      {palesi.map((v) => {
        const foto = v.foto_path ? facce[v.foto_path] : undefined
        return (
          <div key={v.profilo_id} className="votante">
            {foto ? <img className="faccina" src={foto} alt="" loading="lazy" /> : <div className="faccina vuota" aria-hidden="true">😈</div>}
            <span className="nome">{v.soprannome ? `${v.nome} "${v.soprannome}"` : v.nome}</span>
            <Preservativo tipo={TIPO[v.peso]} aperto dimensione={30} />
            <span className="valore">+{v.peso}</span>
          </div>
        )
      })}
      {totaleSegreti > 0 && (
        <div className="votante segreti">
          <div className="faccina vuota" aria-hidden="true">🤫</div>
          <span className="nome">
            {totaleSegreti === 1 ? '1 voto segreto' : `${totaleSegreti} voti segreti`}
            <small>{segreti.map((v) => `${v.quanti} ${NOME_PESO[v.peso][v.quanti === 1 ? 0 : 1]}`).join(' · ')}</small>
          </span>
          <span className="valore">+{segreti.reduce((n, v) => n + v.peso * v.quanti, 0)}</span>
        </div>
      )}
      {!palesi.length && !totaleSegreti && <p className="nota">Nessun voto.</p>}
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
