import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import {
  LETTERE, NOMI_TIPO, nomeDi, secondi, useEsitoQuiz, useMotoreQuiz, usePreferenza, useProssimaTra, useRoundQuiz, useSecondiRimasti, useSerieQuiz,
} from '../../comune/quiz'
import DomandaVerso from '../../comune/DomandaVerso'
import '../../comune/quiz.css'
import { FILONI } from './domandeSquizz'
import { SchedaGadget, gadgetValido } from '../../comune/Gadget'

type Residui = { brano: number; verso: number; lore: Record<string, number> }
type Tipo = 'brano' | 'verso' | 'lore' | 'misto'
const TEMPI = [5, 10, 15, 20, 25, 30, 40, 50, 60]
const PAUSE = [0, 3, 5, 8, 12, 20, 30]
const QUANTE = [1, 3, 5, 10, 15, 20]
const ETICHETTE: Record<Tipo, string> = { brano: '🎧 Brano', verso: '✍️ Verso', lore: '🧠 Fan', misto: '🎲 Misto' }

// Pannello regia dello Squizz. Lo vedono anche gli ospiti in sala: mostra la domanda e chi ha risposto,
// MAI le risposte scelte né la soluzione finché il round è aperto.
// Le serie scorrono da sole (quiz_tick, chiamato da regia e TV); la regia può anticipare la chiusura o fermare.
export default function PannelloQuiz() {
  const serata = useSerata()
  const { round, soluzione, risposte } = useRoundQuiz()
  const serie = useSerieQuiz()
  const esito = useEsitoQuiz()
  const concluso = !!esito?.concluso
  const [tipo, setTipo] = usePreferenza<Tipo>('squizz-regia-tipo', 'brano')
  const [quante, setQuante] = usePreferenza<number>('squizz-regia-quante', 1)
  const [tempo, setTempo] = usePreferenza<number>('squizz-regia-tempo', 15)
  const [pausa, setPausa] = usePreferenza<number>('squizz-regia-pausa', 12)
  const [esclusi, setEsclusi] = usePreferenza<string[]>('squizz-regia-filoni-esclusi', [])
  const [residui, setResidui] = useState<Residui | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)
  const [conferma, setConferma] = useState<null | 'annulla' | 'azzera' | 'concludi' | 'riapri'>(null)
  const aperto = round?.stato === 'aperto'
  const rimasti = useSecondiRimasti(round?.scade_il, aperto)
  const prossima = useProssimaTra(round, serie)
  useMotoreQuiz(round, serie)

  const caricaResidui = useCallback(async () => {
    const { data } = await supabase.rpc('quiz_residui')
    if (data) setResidui(data as Residui)
  }, [])
  useRicaricaSu(['quiz_round'], caricaResidui)

  const filoniScelti = Object.keys(FILONI).filter((k) => !esclusi.includes(k))
  const residuiFan = filoniScelti.reduce((t, k) => t + (residui?.lore[k] ?? 0), 0)
  const residuiTipo: Record<Tipo, number> = {
    brano: residui?.brano ?? 0,
    verso: residui?.verso ?? 0,
    lore: residuiFan,
    misto: (residui?.brano ?? 0) + (residui?.verso ?? 0) + residuiFan,
  }
  const inCorso = aperto || !!serie?.attiva

  async function chiama(fn: string, args: Record<string, unknown> = {}) {
    setAttesa(true)
    const { error } = await supabase.rpc(fn, args)
    setErrore(error ? error.message : null)
    setAttesa(false)
    caricaResidui()
    return !error
  }

  async function tv(attivo: boolean) {
    const { error } = await supabase.from('serata').update({ gioco_attivo: attivo ? 'quiz' : null }).eq('id', 1)
    setErrore(error ? error.message : null)
  }

  async function avvia() {
    await chiama('quiz_imposta_pausa', { pausa_s: pausa })
    chiama('quiz_avvia_serie', {
      tipo, quante, tempo_s: tempo, durata_s: 10,
      filoni: tipo === 'lore' || tipo === 'misto' ? filoniScelti : null,
    })
  }

  // La pausa si può cambiare anche a serie in corso.
  function cambiaPausa(s: number) {
    setPausa(s)
    chiama('quiz_imposta_pausa', { pausa_s: s })
  }

  const sullaTv = serata?.gioco_attivo === 'quiz'
  const giusti = risposte.filter((r) => r.corretta)
  const totaleMs = round ? new Date(round.scade_il).getTime() - new Date(round.aperto_il).getTime() : 1

  return (
    <section className="pannello pannello-largo squizz-regia">
      {/* Comandi */}
      <div className="squizz-comandi">
        <div className="squizz-tipi" role="radiogroup" aria-label="Tipo di domande">
          {(Object.keys(ETICHETTE) as Tipo[]).map((t) => (
            <button key={t} role="radio" aria-checked={tipo === t} className={`squizz-tipo ${tipo === t ? 'scelto' : ''}`}
              onClick={() => setTipo(t)} disabled={inCorso}>
              <span>{ETICHETTE[t]}</span>
              <small>{residui ? `${residuiTipo[t]} rimaste` : '…'}</small>
            </button>
          ))}
        </div>
        <div className="squizz-scelte">
          <label>Quante
            <select value={quante} onChange={(e) => setQuante(Number(e.target.value))} disabled={inCorso}>
              {QUANTE.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>Tempo
            <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))} disabled={inCorso}>
              {TEMPI.map((s) => <option key={s} value={s}>{s} s</option>)}
            </select>
          </label>
          <label>Pausa
            <select value={pausa} onChange={(e) => cambiaPausa(Number(e.target.value))}>
              {PAUSE.map((s) => <option key={s} value={s}>{s} s</option>)}
            </select>
          </label>
        </div>
        <div className="squizz-azioni">
          {inCorso ? (
            <button className="pericolo" disabled={attesa || !serie?.attiva} onClick={() => chiama('quiz_ferma_serie')}
              title="Finisce il round in corso e non ne lancia altri">⏹ Ferma serie</button>
          ) : (
            <button className="primario" disabled={attesa || concluso || !residui || residuiTipo[tipo] === 0} onClick={avvia}>
              ▶ Avvia {quante > 1 ? `${quante} domande` : '1 domanda'}
            </button>
          )}
          <button className={sullaTv ? 'secondario acceso' : 'secondario'} onClick={() => tv(!sullaTv)}>
            📺 TV {sullaTv ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {(tipo === 'lore' || tipo === 'misto') && (
        <div className="squizz-filoni">
          <span className="nota">Categorie fan ({residuiFan} rimaste):</span>
          {Object.entries(FILONI).map(([k, n]) => {
            const acceso = !esclusi.includes(k)
            return (
              <button key={k} className={`squizz-filone ${acceso ? 'acceso' : ''}`} disabled={inCorso} aria-pressed={acceso}
                onClick={() => setEsclusi(acceso ? [...esclusi, k] : esclusi.filter((x) => x !== k))}>
                {n} <small>{residui?.lore[k] ?? 0}</small>
              </button>
            )
          })}
        </div>
      )}

      {concluso && esito && (
        <div className="squizz-esito-regia">
          <div>
            <strong>🏁 Squizz concluso.</strong> Vince {esito.vincitore ? nomeDi(esito.vincitore) : '?'} con {esito.punti_vincitore} punti
            {esito.sorteggiato && <> (sorteggiato tra {esito.pari_merito} a pari merito)</>}.
            {esito.gadget_esaurito && <> Pila gadget esaurita: niente statuina.</>}
            {' '}Per altre domande tocca “Riapri Squizz” in fondo.
          </div>
          {gadgetValido(esito.gadget) && <SchedaGadget gadget={esito.gadget!} titolo="Da consegnare al vincitore" />}
        </div>
      )}

      <p className="nota">In Analità conta la posizione, non i punti grezzi (scala nella scheda 🏆 Analità).</p>
      {errore && <p className="errore">{errore}</p>}
      {serie?.errore && !serie.attiva && <p className="nota">Ultima serie finita: {serie.errore}</p>}

      {/* Stato: domanda e chi ha risposto sì; scelte e soluzione solo a round chiuso */}
      {round ? (
        <div className="squizz-stato">
          <div className="squizz-stato-sx">
            <div className="squizz-stato-testa">
              <strong>Round {round.numero} · {NOMI_TIPO[round.tipo]}</strong>
              {serie?.attiva && <span className="squizz-pillola">Serie {serie.fatte} di {serie.totale}</span>}
              {aperto && <span className="quiz-conto">{rimasti}</span>}
              {!aperto && prossima !== null && (
                <span className="squizz-pillola">{prossima > 0 ? `Prossima tra ${prossima} s` : 'Arriva la prossima…'}</span>
              )}
              {!aperto && !serie?.attiva && <span className="squizz-pillola">Chiuso</span>}
            </div>
            {aperto && rimasti != null && (
              <div className="tv-quiz-barra"><div style={{ width: `${Math.min(100, (rimasti * 1000 / totaleMs) * 100)}%` }} /></div>
            )}
            {round.tipo === 'brano'
              ? <p className="squizz-domanda">{aperto ? '🎧 Estratto in riproduzione: che brano è?' : `🎧 Era “${soluzione?.brano?.titolo ?? '…'}”`}</p>
              : round.domanda && <DomandaVerso tipo={round.tipo} className="squizz-domanda" testo={round.domanda} />}
            {!aperto && soluzione && (
              <p className="squizz-giusta">Giusta: {LETTERE[soluzione.corretta]}. {round.opzioni[soluzione.corretta]}</p>
            )}
            {aperto && (
              <div className="squizz-stato-tasti">
                {round.tipo === 'brano' && (
                  <button className="secondario" disabled={attesa} onClick={() => chiama('quiz_riascolta', { round_id: round.id })}>🔁 Riascolta</button>
                )}
                <button className="primario" disabled={attesa} onClick={() => chiama('quiz_chiudi', { round_id: round.id })}>Chiudi ora</button>
              </div>
            )}
          </div>
          <div className="squizz-stato-dx">
            {aperto ? (
              <>
                <h3>Hanno risposto: {round.risposte}</h3>
                <div className="squizz-chi">
                  {risposte.map((r) => <span key={r.profilo_id}>{r.profilo?.nome ?? '?'}</span>)}
                </div>
              </>
            ) : (
              <>
                <h3>I più veloci ({giusti.length} di {risposte.length} giusti)</h3>
                {giusti.length === 0 && <p className="nota">Nessuno ci ha preso.</p>}
                <ol className="squizz-veloci">
                  {giusti.slice(0, 8).map((r) => (
                    <li key={r.profilo_id}><span>{r.posizione}° {nomeDi(r.profilo)}</span><span>{secondi(r.tempo_ms)} · +{r.punti}</span></li>
                  ))}
                </ol>
              </>
            )}
          </div>
        </div>
      ) : (
        <p className="vuoto">Nessun round ancora. Scegli il tipo, quante domande e premi Avvia.</p>
      )}

      {/* Azioni pericolose, defilate e con conferma */}
      <div className="squizz-altro-riga">
        {conferma === null && (
          <>
            <button className="secondario" disabled={!round} onClick={() => setConferma('annulla')}>
              Annulla la domanda {round ? round.numero : ''}
            </button>
            <button className="secondario" onClick={() => setConferma('azzera')}>Azzera tutto lo Squizz</button>
            {concluso
              ? <button className="secondario" onClick={() => setConferma('riapri')}>Riapri Squizz</button>
              : <button className="primario" disabled={attesa} onClick={() => setConferma('concludi')}>🏁 Concludi Squizz</button>}
          </>
        )}
        {conferma === 'concludi' && (
          <>
            <span>Concludo lo Squizz? Fermo le serie, decreto il vincitore (a sorte se c'è parità) e gli do un gadget. Dopo non partono altre domande finché non riapri.</span>
            <button className="pericolo" onClick={() => { setConferma(null); chiama('quiz_concludi') }}>Sì, concludi</button>
            <button className="secondario" onClick={() => setConferma(null)}>No</button>
          </>
        )}
        {conferma === 'riapri' && (
          <>
            <span>Riapro lo Squizz? Il gadget del vincitore torna nella pila e si possono fare altre domande.</span>
            <button className="pericolo" onClick={() => { setConferma(null); chiama('quiz_riapri') }}>Sì, riapri</button>
            <button className="secondario" onClick={() => setConferma(null)}>No</button>
          </>
        )}
        {conferma === 'annulla' && round && (
          <>
            <span>Annullo la domanda {round.numero}? Toglie i punti e la domanda resta consumata.</span>
            <button className="pericolo" onClick={() => { setConferma(null); chiama('quiz_annulla', { round_id: round.id }) }}>Sì, annulla</button>
            <button className="secondario" onClick={() => setConferma(null)}>No</button>
          </>
        )}
        {conferma === 'azzera' && (
          <>
            <span>Cancello round, risposte, punti e domande già uscite?</span>
            <button className="pericolo" onClick={() => { setConferma(null); chiama('quiz_azzera') }}>Sì, azzera tutto</button>
            <button className="secondario" onClick={() => setConferma(null)}>No</button>
          </>
        )}
      </div>
    </section>
  )
}
