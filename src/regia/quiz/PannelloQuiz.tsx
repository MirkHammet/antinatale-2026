import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import { LETTERE, NOMI_TIPO, nomeDi, secondi, useChiusuraAutomatica, useRoundQuiz, useSecondiRimasti } from '../../comune/quiz'
import DomandaVerso from '../../comune/DomandaVerso'
import '../../comune/quiz.css'
import { FILONI, leggiDomande } from './domandeSquizz'

// Pannello regia del quiz: lancia i round, li chiude, mostra soluzione e risultati.
export default function PannelloQuiz() {
  const serata = useSerata()
  const { round, soluzione, risposte } = useRoundQuiz()
  const [durata, setDurata] = useState(10)
  const [tempo, setTempo] = useState(25)
  const [errore, setErrore] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)
  const [conferma, setConferma] = useState(false)
  const [filone, setFilone] = useState('')
  const [perFilone, setPerFilone] = useState<Record<string, number>>({})
  const [incolla, setIncolla] = useState<string | null>(null)
  const [esitoImport, setEsitoImport] = useState<string | null>(null)
  const caricaConteggi = useCallback(async () => {
    const { data } = await supabase.from('quiz_domande').select('filone').eq('attiva', true)
    const conti: Record<string, number> = {}
    for (const d of (data as { filone: string }[]) ?? []) conti[d.filone] = (conti[d.filone] ?? 0) + 1
    setPerFilone(conti)
  }, [])
  useRicaricaSu(['quiz_round'], caricaConteggi)
  const totaleDomande = Object.values(perFilone).reduce((a, b) => a + b, 0)

  async function importa() {
    const { domande, problemi } = leggiDomande(incolla ?? '')
    if (!domande.length) {
      setEsitoImport('Non trovo domande nel testo incollato: incolla tutto il file squizz-quiz.md.')
      return
    }
    setAttesa(true)
    const { data, error } = await supabase.rpc('quiz_importa_domande', { domande })
    setAttesa(false)
    setEsitoImport(error ? error.message : `Caricate ${data} domande.${problemi.length ? ` Scartate: ${problemi.join('; ')}` : ''}`)
    if (!error) {
      setIncolla(null)
      caricaConteggi()
    }
  }
  const aperto = round?.stato === 'aperto'
  const rimasti = useSecondiRimasti(round?.scade_il, aperto)
  useChiusuraAutomatica(round)

  async function chiama(fn: string, args: Record<string, unknown> = {}) {
    setAttesa(true)
    const { error } = await supabase.rpc(fn, args)
    setErrore(error ? error.message : null)
    setAttesa(false)
  }

  async function tv(attivo: boolean) {
    const { error } = await supabase.from('serata').update({ gioco_attivo: attivo ? 'quiz' : null }).eq('id', 1)
    setErrore(error ? error.message : null)
  }

  const sullaTv = serata?.gioco_attivo === 'quiz'

  return (
    <section className="pannello">
      <h2 className="sezione">Squizz</h2>
      <div className="riga">
        <button className={sullaTv ? 'pericolo' : 'secondario'} onClick={() => tv(!sullaTv)}>
          {sullaTv ? 'Togli lo Squizz dalla TV' : 'Mostra lo Squizz sulla TV'}
        </button>
      </div>

      <div className="riga">
        <button className="primario" style={{ flex: 1 }} disabled={aperto || attesa}
          onClick={() => chiama('quiz_lancia', { tipo: 'brano', durata_s: durata, tempo_s: tempo })}>
          🎧 Indovina il brano
        </button>
        <button className="primario" style={{ flex: 1 }} disabled={aperto || attesa}
          onClick={() => chiama('quiz_lancia', { tipo: 'verso', tempo_s: tempo })}>
          ✍️ Completa il verso
        </button>
      </div>
      <div className="riga">
        <button className="primario" style={{ flex: 1 }} disabled={aperto || attesa || !totaleDomande}
          onClick={() => chiama('quiz_lancia_lore', { filone: filone || null, tempo_s: tempo })}>
          🧠 Domanda da veri fan
        </button>
        <select style={{ flex: 1 }} value={filone} onChange={(e) => setFilone(e.target.value)}>
          <option value="">Tutti i filoni ({totaleDomande})</option>
          {Object.entries(FILONI).map(([k, n]) => (
            <option key={k} value={k} disabled={!perFilone[k]}>{k}. {n} ({perFilone[k] ?? 0})</option>
          ))}
        </select>
      </div>
      <div className="riga">
        <label style={{ flex: 1 }}>
          Estratto
          <select value={durata} onChange={(e) => setDurata(Number(e.target.value))}>
            {[5, 8, 10, 15, 20].map((s) => <option key={s} value={s}>{s} secondi</option>)}
          </select>
        </label>
        <label style={{ flex: 1 }}>
          Tempo per rispondere
          <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))}>
            {[15, 20, 25, 30, 45, 60].map((s) => <option key={s} value={s}>{s} secondi</option>)}
          </select>
        </label>
      </div>

      {round && (
        <div className="scheda" style={{ display: 'grid', gap: 8 }}>
          <div className="quiz-testa">
            <strong>Round {round.numero} · {NOMI_TIPO[round.tipo]} · {round.stato}</strong>
            {aperto && <span className={`quiz-conto ${(rimasti ?? 0) <= 5 ? 'urgente' : ''}`}>{rimasti}</span>}
          </div>
          {round.domanda && <DomandaVerso tipo={round.tipo} className="quiz-domanda piccola" testo={round.domanda} />}
          <ol className="quiz-opzioni esito">
            {round.opzioni.map((o, i) => (
              <li key={i} className={soluzione?.corretta === i ? 'giusta' : ''}>
                <span className="lettera">{LETTERE[i]}</span>{o}
                <span style={{ marginLeft: 'auto' }}>{risposte.filter((r) => r.scelta === i).length || ''}</span>
              </li>
            ))}
          </ol>
          {soluzione?.brano && round.tipo === 'brano' && (
            <p className="nota">
              {soluzione.brano.gruppo}{soluzione.brano.album ? ` · ${soluzione.brano.album.titolo}` : ''}
              {soluzione.inizio_s != null ? ` · estratto da ${Math.floor(soluzione.inizio_s / 60)}:${String(Math.floor(soluzione.inizio_s % 60)).padStart(2, '0')}` : ''}
            </p>
          )}
          <p className="nota">Risposte: {round.risposte}</p>
          {aperto && (
            <div className="riga">
              {round.tipo === 'brano' && (
                <button className="secondario" disabled={attesa} onClick={() => chiama('quiz_riascolta', { round_id: round.id })}>🔁 Riascolta</button>
              )}
              <button className="primario" disabled={attesa} onClick={() => chiama('quiz_chiudi', { round_id: round.id })}>Chiudi ora</button>
              <button className="pericolo" disabled={attesa} onClick={() => chiama('quiz_annulla', { round_id: round.id })}>Annulla</button>
            </div>
          )}
          {round.stato === 'chiuso' && (
            <>
              <ul className="registro">
                {risposte.map((r) => (
                  <li key={r.profilo_id}>
                    <span>{r.corretta ? '✅' : '❌'} {nomeDi(r.profilo)} · {secondi(r.tempo_ms)}</span>
                    <span>{r.punti ? `+${r.punti}` : ''}</span>
                  </li>
                ))}
              </ul>
              <button className="secondario" disabled={attesa} onClick={() => chiama('quiz_annulla', { round_id: round.id })}>
                Annulla il round e togli i punti
              </button>
            </>
          )}
        </div>
      )}

      {incolla === null ? (
        <button className="secondario" onClick={() => { setIncolla(''); setEsitoImport(null) }}>
          Carica o aggiorna le domande da veri fan ({totaleDomande} caricate)
        </button>
      ) : (
        <div className="modulo-regia">
          <textarea rows={6} value={incolla} onChange={(e) => setIncolla(e.target.value)}
            placeholder="Incolla qui tutto il file squizz-quiz.md dei file del progetto" />
          <div className="riga">
            <button className="primario" disabled={attesa || !incolla.trim()} onClick={importa}>Carica</button>
            <button className="secondario" onClick={() => setIncolla(null)}>Annulla</button>
          </div>
        </div>
      )}
      {esitoImport && <p className="nota">{esitoImport}</p>}

      {conferma ? (
        <div className="riga">
          <button className="pericolo" onClick={() => { setConferma(false); chiama('quiz_azzera') }}>Sì, cancella round e punti dello Squizz</button>
          <button className="secondario" onClick={() => setConferma(false)}>No</button>
        </div>
      ) : (
        <button className="secondario" onClick={() => setConferma(true)}>Azzera lo Squizz (dopo la prova generale)</button>
      )}
      {errore && <p className="errore">{errore}</p>}
    </section>
  )
}
