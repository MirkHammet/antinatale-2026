import { LETTERE, NOMI_TIPO, nomeDi, secondi, useChiusuraAutomatica, useClassificaQuiz, useRoundQuiz, useSecondiRimasti } from '../../comune/quiz'
import DomandaVerso from '../../comune/DomandaVerso'
import '../../comune/quiz.css'

// Schermata TV del quiz: domanda e conto alla rovescia mentre il round è aperto, poi soluzione e più veloci.
// Non suona nulla: l'estratto lo suona il player con il comando 'estratto'.
export default function SchermoQuiz() {
  const { round, soluzione, risposte } = useRoundQuiz()
  const classifica = useClassificaQuiz(8)
  const aperto = round?.stato === 'aperto'
  const rimasti = useSecondiRimasti(round?.scade_il, aperto)
  useChiusuraAutomatica(round)

  if (!round) {
    return (
      <div className="tv-quiz">
        <h1 className="titolo-bangers">SQUIZZ ANTINATALE</h1>
        <p className="marker tv-quiz-sotto">Indovina il brano · Completa il verso</p>
        <p className="tv-quiz-sotto">Aprite l’app, scheda Giochi: si risponde dal telefono. Più veloci = più punti.</p>
      </div>
    )
  }

  const giusti = risposte.filter((r) => r.corretta)
  const totale = new Date(round.scade_il).getTime() - new Date(round.aperto_il).getTime()

  return (
    <div className="tv-quiz">
      <div className="tv-quiz-testa">
        <span className="titolo-bangers piccolo">SQUIZZ · ROUND {round.numero}</span>
        <span className="anton tv-quiz-tipo">{NOMI_TIPO[round.tipo]}</span>
        {aperto && <span className={`quiz-conto tv ${(rimasti ?? 0) <= 5 ? 'urgente' : ''}`}>{rimasti}</span>}
      </div>
      {aperto && rimasti != null && (
        <div className="tv-quiz-barra"><div style={{ width: `${Math.min(100, (rimasti * 1000 / totale) * 100)}%` }} /></div>
      )}

      {round.tipo === 'brano'
        ? <p className="marker tv-quiz-domanda">{aperto ? '🎧 Che brano è?' : soluzione?.brano?.titolo ?? ''}</p>
        : <DomandaVerso tipo={round.tipo} className="tv-quiz-domanda verso" testo={round.domanda ?? ''} />}

      <ol className="tv-quiz-opzioni">
        {round.opzioni.map((o, i) => {
          const giusta = !aperto && soluzione?.corretta === i
          const quanti = !aperto ? risposte.filter((r) => r.scelta === i).length : null
          return (
            <li key={i} className={`o${i} ${!aperto ? (giusta ? 'giusta' : 'spenta') : ''}`}>
              <span className="lettera">{LETTERE[i]}</span>
              <span className="testo">{o}</span>
              {quanti != null && <span className="quanti">{quanti}</span>}
            </li>
          )
        })}
      </ol>

      {aperto ? (
        <p className="tv-quiz-sotto anton">Risposte arrivate: {round.risposte}</p>
      ) : (
        <div className="tv-quiz-risultati">
          <div>
            <h2 className="anton">I più veloci</h2>
            {giusti.length === 0 && <p className="marker">Nessuno ci ha preso. Vergognatevi.</p>}
            <ol>
              {giusti.slice(0, 5).map((r) => (
                <li key={r.profilo_id}><span>{r.posizione}° {nomeDi(r.profilo)}</span><span>{secondi(r.tempo_ms)} · +{r.punti}</span></li>
              ))}
            </ol>
          </div>
          {classifica.length > 0 && (
            <div>
              <h2 className="anton">Classifica Squizz</h2>
              <ol>
                {classifica.map((c, i) => (
                  <li key={c.profilo_id}><span>{i + 1}. {c.nome}</span><span>{c.quiz}</span></li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
