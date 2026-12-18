import {
  LETTERE, NOMI_TIPO, nomeDi, secondi, useClassificaQuiz, useFacce, useMotoreQuiz, useProssimaTra, useRoundQuiz, useSecondiRimasti, useSerieQuiz,
} from '../../comune/quiz'
import DomandaVerso from '../../comune/DomandaVerso'
import '../../comune/quiz.css'

// Schermata TV dello Squizz.
// Round aperto: domanda, 4 risposte e conto alla rovescia (si può giocare guardando la TV e usare il telefono da telecomando).
// Rivelazione su tre colonne a tutta altezza: domanda e risposte con quanti le hanno scelte, i più veloci, la classifica (con le facce).
// Non suona nulla: l'estratto lo suona il player con il comando 'estratto'. La TV fa girare anche il motore (quiz_tick).
export default function SchermoQuiz() {
  const { round, soluzione, risposte } = useRoundQuiz()
  const serie = useSerieQuiz()
  const classifica = useClassificaQuiz(12)
  const facce = useFacce([...classifica.map((c) => c.foto_path), ...risposte.map((r) => r.profilo?.foto_path)])
  const aperto = round?.stato === 'aperto'
  const rimasti = useSecondiRimasti(round?.scade_il, aperto)
  const prossima = useProssimaTra(round, serie)
  useMotoreQuiz(round, serie)

  if (!round) {
    return (
      <div className="tv-quiz">
        <h1 className="titolo-bangers">SQUIZZ ANTINATALE</h1>
        <p className="marker tv-quiz-sotto">Indovina il brano · Completa il verso · Domanda da veri fan</p>
        <p className="tv-quiz-sotto">Aprite l’app, scheda Giochi: si risponde dal telefono. Più veloci = più punti.</p>
      </div>
    )
  }

  const totale = new Date(round.scade_il).getTime() - new Date(round.aperto_il).getTime()
  const testa = (
    <div className="tv-quiz-testa">
      <span className="titolo-bangers piccolo">SQUIZZ · ROUND {round.numero}</span>
      <span className="anton tv-quiz-tipo">
        {NOMI_TIPO[round.tipo]}
        {serie?.attiva && <span className="tv-quiz-serie"> · {serie.fatte} di {serie.totale}</span>}
      </span>
      {aperto && <span className="quiz-conto tv-conto">{rimasti}</span>}
      {!aperto && prossima !== null && <span className="anton tv-quiz-prossima">{prossima > 0 ? `Prossima tra ${prossima}` : 'Arriva la prossima…'}</span>}
    </div>
  )

  if (aperto) {
    return (
      <div className="tv-quiz">
        {testa}
        {rimasti != null && (
          <div className="tv-quiz-barra"><div style={{ width: `${Math.min(100, (rimasti * 1000 / totale) * 100)}%` }} /></div>
        )}
        {round.tipo === 'brano'
          ? <p className="marker tv-quiz-domanda">🎧 Che brano è?</p>
          : <DomandaVerso tipo={round.tipo} className={`tv-quiz-domanda verso ${round.tipo}`} testo={round.domanda ?? ''} />}
        <ol className="tv-quiz-opzioni">
          {round.opzioni.map((o, i) => (
            <li key={i} className={`o${i}`}>
              <span className="lettera">{LETTERE[i]}</span>
              <span className="testo">{o}</span>
            </li>
          ))}
        </ol>
        <p className="tv-quiz-sotto anton">Risposte arrivate: {round.risposte}</p>
      </div>
    )
  }

  // Rivelazione
  const giusti = risposte.filter((r) => r.corretta)
  return (
    <div className="tv-quiz rivelazione">
      {testa}
      <div className="tv-quiz-meta">
        <div className="tv-quiz-sinistra">
          {round.tipo === 'brano'
            ? <p className="marker tv-quiz-domanda piccola">🎧 Era {soluzione?.brano ? `“${soluzione.brano.titolo}” (${soluzione.brano.gruppo})` : '…'}</p>
            : <DomandaVerso tipo={round.tipo} className={`tv-quiz-domanda verso piccola ${round.tipo}`} testo={round.domanda ?? ''} />}
          <ol className="tv-quiz-opzioni colonna">
            {round.opzioni.map((o, i) => {
              const giusta = soluzione?.corretta === i
              const quanti = risposte.filter((r) => r.scelta === i).length
              return (
                <li key={i} className={`o${i} ${giusta ? 'giusta' : 'spenta'}`}>
                  <span className="lettera">{LETTERE[i]}</span>
                  <span className="testo">{o}</span>
                  <span className="quanti">{quanti}</span>
                </li>
              )
            })}
          </ol>
        </div>
        <div className="tv-quiz-pannello">
          <h2 className="anton">I più veloci</h2>
          {giusti.length === 0 && <p className="marker">Nessuno ci ha preso. Vergognatevi.</p>}
          <ol>
            {giusti.slice(0, 10).map((r) => (
              <RigaFaccia key={r.profilo_id} foto={r.profilo?.foto_path ? facce[r.profilo.foto_path] : undefined}
                nome={`${r.posizione}° ${nomeDi(r.profilo)}`} valore={`${secondi(r.tempo_ms)} · +${r.punti}`} />
            ))}
          </ol>
        </div>
        <div className="tv-quiz-pannello">
          <h2 className="anton">Classifica Squizz</h2>
          <ol>
            {classifica.map((c, i) => (
              <RigaFaccia key={c.profilo_id} foto={c.foto_path ? facce[c.foto_path] : undefined}
                nome={`${i + 1}. ${c.nome}`} valore={String(c.quiz)} />
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}

function RigaFaccia({ foto, nome, valore }: { foto?: string; nome: string; valore: string }) {
  return (
    <li>
      {foto ? <img className="tv-faccina" src={foto} alt="" /> : <span className="tv-faccina vuota" aria-hidden="true">😈</span>}
      <span className="nome">{nome}</span>
      <span className="valore">{valore}</span>
    </li>
  )
}
