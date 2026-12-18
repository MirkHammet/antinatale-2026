import { useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { conSegno, notaSquizz, useAnalita } from '../../comune/analita'
import { inviaComando } from '../../comune/player'

// Classifica dell'Analità per lo staff, in tempo reale, pensata per il tablet in orizzontale:
// totale e punti gioco per gioco (Squizz normalizzato, con il grezzo e la posizione accanto).
export default function PannelloAnalita() {
  const { righe, facce } = useAnalita()
  const [esito, setEsito] = useState<string | null>(null)
  const [scale, setScale] = useState<{ quiz: number[]; torneo: number[] } | null>(null)

  // Le scale stanno in un posto solo nel database (private.punti_scala).
  useEffect(() => {
    Promise.all([supabase.rpc('punti_scala', { p_gioco: 'quiz' }), supabase.rpc('punti_scala', { p_gioco: 'torneo' })]).then(([q, t]) =>
      setScale({ quiz: (q.data as number[] | null) ?? [], torneo: (t.data as number[] | null) ?? [] }),
    )
  }, [])

  async function mostraSullaTv() {
    const errore = await inviaComando('vista', { vista: 'classifica' })
    setEsito(errore ?? 'Fatto: la TV mostra le classifiche (se non c’è un gioco o una proiezione attiva).')
  }

  return (
    <section className="pannello pannello-largo">
      <div className="riga spazio a-capo">
        <h2 className="sezione">🏆 Analità</h2>
        <button className="primario" onClick={mostraSullaTv}>📺 Mostra sulla TV</button>
      </div>
      {esito && <p className="nota">{esito}</p>}
      <p className="nota">
        Squizz: conta la posizione tra i partecipanti ({scale?.quiz.join(', ') ?? '…'}; pari merito = media).
        Torneo: {scale?.torneo.join(', ') ?? '…'}. Rota: ±5/±10. Trombola: punti dei premi.
      </p>
      {!righe ? (
        <p className="nota">Carico...</p>
      ) : (
        <div className="analita-tabella" role="table" aria-label="Classifica dell'Analità">
          <div className="analita-riga testata" role="row">
            <span>#</span><span /><span>Chi</span>
            <span>🎱 Trombola</span><span>❓ Squizz</span><span>🎡 Rota</span><span>🥊 Torneo</span><span>✋ A mano</span>
            <span>Totale</span>
          </div>
          {righe.map((r, i) => {
            const foto = r.foto_path ? facce[r.foto_path] : undefined
            const nota = notaSquizz(r)
            return (
              <div key={r.profilo_id} className={`analita-riga podio-${i + 1} ${r.partecipa ? '' : 'spenta'}`} role="row">
                <span className="pos">{i + 1}</span>
                {foto ? <img className="faccina" src={foto} alt="" loading="lazy" /> : <span className="faccina vuota" aria-hidden="true">😈</span>}
                <span className="chi">{r.nome}{r.soprannome && <small>“{r.soprannome}”</small>}</span>
                <span>{conSegno(r.tombola)}</span>
                <span>{conSegno(r.quiz)}{nota && <small>{nota}</small>}</span>
                <span>{conSegno(r.ruota)}</span>
                <span>{conSegno(r.torneo)}</span>
                <span>{conSegno(r.altro)}</span>
                <span className="totale">{r.totale}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
