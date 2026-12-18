import { useCallback, useState } from 'react'
import { supabase } from '../comune/supabase'
import { conSegno, useAnalita, vociAnalita, type RigaAnalita } from '../comune/analita'
import { useRicaricaSu } from '../comune/usaDati'
import type { StatoPlayer } from '../comune/player'

type RigaBrano = { brano_id: string; punti: number; voti: number; brani: { titolo: string; gruppo: string } | null }

// Tra un brano e l'altro: classifica della setlist (39 brani su 3 colonne) e classifica generale dei giochi (una colonna).
export default function SchermoClassifica({ stato }: { stato: StatoPlayer }) {
  const [brani, setBrani] = useState<RigaBrano[]>([])
  const { righe, facce } = useAnalita()
  const persone = (righe ?? []).slice(0, 13)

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
  useRicaricaSu(['classifica_brani'], caricaBrani)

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
          <h2 className="sezione">🏆 Analità</h2>
          {persone.length === 0 && <p className="vuoto">Ancora nessun iscritto</p>}
          <ol className="tv-lista persone">
            {persone.map((r, i) => (
              <li key={r.profilo_id} className={`podio-${i + 1}`}>
                <span className="pos">{i + 1}</span>
                {r.foto_path && facce[r.foto_path] ? <img className="faccia" src={facce[r.foto_path]} alt="" /> : <span className="faccia vuota">😈</span>}
                <span className="nome">{r.nome}<small>{dettaglio(r)}</small></span>
                <span className="punti">{r.totale}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}

// Sotto il nome: soprannome e punti dei giochi in cui ha fatto qualcosa (Squizz con posizione).
function dettaglio(r: RigaAnalita): string {
  const giochi = vociAnalita(r)
    .filter((v) => v.punti !== 0)
    .map((v) => `${v.emoji} ${conSegno(v.punti)}${v.id === 'quiz' && r.quiz_posizione ? ` (${r.quiz_posizione}°)` : ''}`)
  return [r.soprannome ? `“${r.soprannome}”` : '', ...giochi].filter(Boolean).join(' · ')
}
