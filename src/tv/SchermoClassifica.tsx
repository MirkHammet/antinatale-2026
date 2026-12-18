import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../comune/supabase'
import { urlFacce } from '../comune/grafica'
import { useRicaricaSu } from '../comune/usaDati'
import type { StatoPlayer } from '../comune/player'

type RigaBrano = { brano_id: string; punti: number; voti: number; brani: { titolo: string; gruppo: string } | null }
type RigaGenerale = { profilo_id: string; nome: string; soprannome: string | null; foto_path: string | null; totale: number }

// Tra un brano e l'altro: classifica della setlist (39 brani su 3 colonne) e classifica generale dei giochi (una colonna).
export default function SchermoClassifica({ stato }: { stato: StatoPlayer }) {
  const [brani, setBrani] = useState<RigaBrano[]>([])
  const [persone, setPersone] = useState<RigaGenerale[]>([])
  const [facce, setFacce] = useState<Record<string, string>>({})

  const caricaBrani = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_brani')
      .select('brano_id, punti, voti, brani (titolo, gruppo)')
      .gt('voti', 0)
      .order('punti', { ascending: false })
      .order('voti', { ascending: false })
      .limit(39)
    setBrani((data as unknown as RigaBrano[]) ?? [])
  }, [])
  const caricaPersone = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_generale')
      .select('profilo_id, nome, soprannome, foto_path, totale')
      .order('totale', { ascending: false })
      .order('nome')
      .limit(13)
    setPersone((data as RigaGenerale[]) ?? [])
  }, [])
  useRicaricaSu(['classifica_brani'], caricaBrani)
  useRicaricaSu(['punti', 'profili'], caricaPersone)

  useEffect(() => {
    urlFacce(persone.map((p) => p.foto_path ?? '')).then(setFacce)
  }, [persone])

  return (
    <div className="tv-classifica">
      <h1 className="titolo-bangers tv-titolo">ANTINATALE 2026</h1>
      {stato.pausa_tra_brani_s != null && stato.prossimo && (
        <p className="tv-annuncio anton">Tra {stato.pausa_tra_brani_s} secondi: <span className="fuoco">{stato.prossimo}</span></p>
      )}
      <div className="tv-colonne fitta">
        <section>
          <h2 className="sezione">🎸 Setlist più votata</h2>
          {brani.length === 0 && <p className="vuoto">Ancora nessun voto</p>}
          <ol className="tv-lista setlist">
            {brani.map((r, i) => (
              <li key={r.brano_id} className={`podio-${i + 1}`}>
                <span className="pos">{i + 1}</span>
                <span className="nome">{r.brani?.titolo}<small>{r.brani?.gruppo}</small></span>
                <span className="punti">{r.punti}</span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="sezione">🏆 Classifica dei giochi</h2>
          {persone.length === 0 && <p className="vuoto">Ancora nessun iscritto</p>}
          <ol className="tv-lista persone">
            {persone.map((r, i) => (
              <li key={r.profilo_id} className={`podio-${i + 1}`}>
                <span className="pos">{i + 1}</span>
                {r.foto_path && facce[r.foto_path] ? <img className="faccia" src={facce[r.foto_path]} alt="" /> : <span className="faccia vuota">😈</span>}
                <span className="nome">{r.nome}{r.soprannome && <small>“{r.soprannome}”</small>}</span>
                <span className="punti">{r.totale}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
