import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { supabase } from '../../../comune/supabase'
import { useSessione } from '../../../comune/sessione'
import { LETTERE, NOMI_TIPO, nomeDi, secondi, useClassificaQuiz, useRoundQuiz, type RoundQuiz } from '../../../comune/quiz'
import DomandaVerso from '../../../comune/DomandaVerso'
import '../../../comune/quiz.css'

// Quiz lato ospite: 4 opzioni grandi, una risposta per round. Il tempo lo misura il telefono
// dalla comparsa delle opzioni al tocco, così il ritardo di rete non penalizza nessuno.
export default function Quiz() {
  const { profilo } = useSessione()
  const { round, soluzione, risposte, pronto } = useRoundQuiz()
  const classifica = useClassificaQuiz(10)
  const mia = risposte.find((r) => r.profilo_id === profilo?.id) ?? null

  if (!pronto) return <p className="vuoto">Carico...</p>

  return (
    <div className="quiz">
      {!round && <p className="vuoto marker">Lo Squizz non è ancora partito. Tieni il telefono in mano e le chiappe aperte.</p>}

      {round?.stato === 'aperto' && !mia && <Domanda round={round} />}

      {round?.stato === 'aperto' && mia && (
        <div className="scheda quiz-attesa">
          <p className="marker">Risposta {LETTERE[mia.scelta]} inviata in {secondi(mia.tempo_ms)}</p>
          <p className="quiz-scelta">{round.opzioni[mia.scelta]}</p>
          <p className="nota">Hanno risposto in {round.risposte}. Aspetta la chiusura del round per sapere se hai culo.</p>
        </div>
      )}

      {round && round.stato === 'chiuso' && (
        <section>
          <h2 className="sezione">Round {round.numero} · {NOMI_TIPO[round.tipo]}</h2>
          {round.domanda && <DomandaVerso tipo={round.tipo} className="quiz-domanda piccola" testo={round.domanda} />}
          <ol className="quiz-opzioni esito">
            {round.opzioni.map((o, i) => (
              <li key={i} className={`${soluzione?.corretta === i ? 'giusta' : ''} ${mia?.scelta === i && soluzione?.corretta !== i ? 'sbagliata' : ''}`}>
                <span className="lettera">{LETTERE[i]}</span>{o}
              </li>
            ))}
          </ol>
          {round.tipo === 'brano' && soluzione?.brano && (
            <p className="nota">{soluzione.brano.gruppo}{soluzione.brano.album ? ` · ${soluzione.brano.album.titolo}` : ''}</p>
          )}
          <p className={mia?.corretta ? 'ok' : 'errore'} style={{ marginTop: 10 }}>
            {!mia && 'Non hai risposto. Dormivi?'}
            {mia && mia.corretta && `Giusto! ${mia.posizione}° in ${secondi(mia.tempo_ms)}: +${mia.punti} punti`}
            {mia && mia.corretta === false && 'Sbagliato. Zero punti e tanta vergogna.'}
          </p>
          <ul className="quiz-tempi">
            {risposte.filter((r) => r.corretta).slice(0, 5).map((r) => (
              <li key={r.profilo_id}>
                <span>{r.posizione}° {nomeDi(r.profilo)}</span>
                <span>{secondi(r.tempo_ms)} · +{r.punti}</span>
              </li>
            ))}
          </ul>
          <p className="nota" style={{ marginTop: 8 }}>Il prossimo round appare qui da solo.</p>
        </section>
      )}

      {classifica.length > 0 && (
        <section style={{ marginTop: 20 }}>
          <h2 className="sezione">Classifica dello Squizz</h2>
          {classifica.map((c, i) => (
            <div key={c.profilo_id} className={`riga-classifica podio-${i + 1}`}>
              <span className="pos">{i + 1}</span>
              <span>{c.nome}{c.soprannome ? <span className="medaglie"> ({c.soprannome})</span> : null}</span>
              <span className="punti">{c.quiz}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

function Domanda({ round }: { round: RoundQuiz }) {
  const inizio = useRef<number | null>(null)
  const durataMs = new Date(round.scade_il).getTime() - new Date(round.aperto_il).getTime()
  const [rimasti, setRimasti] = useState(Math.ceil(durataMs / 1000))
  const [inviando, setInviando] = useState<number | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const giaToccato = useRef(false)

  // Il cronometro parte al primo frame disegnato con le opzioni (o quando lo schermo torna visibile).
  useLayoutEffect(() => {
    const parti = () => {
      if (inizio.current === null && document.visibilityState === 'visible') {
        requestAnimationFrame(() => {
          if (inizio.current === null) inizio.current = performance.now()
        })
      }
    }
    parti()
    document.addEventListener('visibilitychange', parti)
    return () => document.removeEventListener('visibilitychange', parti)
  }, [round.id])

  useEffect(() => {
    const t = window.setInterval(() => {
      if (inizio.current === null) return
      setRimasti(Math.max(0, Math.ceil((durataMs - (performance.now() - inizio.current)) / 1000)))
    }, 200)
    return () => window.clearInterval(t)
  }, [durataMs])

  async function rispondi(scelta: number) {
    if (giaToccato.current) return
    giaToccato.current = true
    const tempo = Math.round(performance.now() - (inizio.current ?? performance.now()))
    navigator.vibrate?.(30)
    setInviando(scelta)
    const { error } = await supabase.rpc('quiz_rispondi', { round_id: round.id, scelta, tempo_ms: tempo })
    if (error) {
      setErrore(error.message)
      setInviando(null)
      giaToccato.current = false
    }
  }

  return (
    <section>
      <div className="quiz-testa">
        <h2 className="sezione">Round {round.numero} · {NOMI_TIPO[round.tipo]}</h2>
        <span className={`quiz-conto ${rimasti <= 5 ? 'urgente' : ''}`}>{rimasti}</span>
      </div>
      {round.tipo === 'brano'
        ? <p className="marker quiz-domanda">🎧 Ascolta l’estratto! Che brano è?</p>
        : <DomandaVerso tipo={round.tipo} className="quiz-domanda" testo={round.domanda ?? ''} />}
      <ol className="quiz-opzioni">
        {round.opzioni.map((o, i) => (
          <li key={i}>
            <button className={`quiz-opzione o${i} ${inviando === i ? 'scelta' : ''}`} disabled={inviando !== null}
              onPointerDown={() => rispondi(i)} onClick={() => rispondi(i)}>
              <span className="lettera">{LETTERE[i]}</span>{o}
            </button>
          </li>
        ))}
      </ol>
      {errore && <p className="errore">{errore}</p>}
    </section>
  )
}
