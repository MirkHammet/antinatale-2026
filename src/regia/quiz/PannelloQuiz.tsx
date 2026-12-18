import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import {
  NOMI_TIPO, nomeDi, secondi, useMotoreQuiz, usePreferenza, useProssimaTra, useRoundQuiz, useSecondiRimasti, useSerieQuiz,
} from '../../comune/quiz'
import DomandaVerso from '../../comune/DomandaVerso'
import '../../comune/quiz.css'
import { FILONI } from './domandeSquizz'

type Residui = { brano: number; verso: number; lore: Record<string, number> }
type Tipo = 'brano' | 'verso' | 'lore' | 'misto'
const TEMPI = [5, 10, 15, 20, 25, 30, 40, 50, 60]
const QUANTE = [1, 3, 5, 10, 15, 20]
const ETICHETTE: Record<Tipo, string> = { brano: '🎧 Brano', verso: '✍️ Verso', lore: '🧠 Fan', misto: '🎲 Misto' }

// Pannello regia dello Squizz. Lo vedono anche gli ospiti in sala: mostra la domanda ma MAI le risposte
// né la soluzione finché il round è aperto. Le serie scorrono da sole (quiz_tick), la regia può solo anticipare.
export default function PannelloQuiz() {
  const serata = useSerata()
  const { round, risposte } = useRoundQuiz()
  const serie = useSerieQuiz()
  const [tipo, setTipo] = usePreferenza<Tipo>('squizz-regia-tipo', 'brano')
  const [quante, setQuante] = usePreferenza<number>('squizz-regia-quante', 1)
  const [tempo, setTempo] = usePreferenza<number>('squizz-regia-tempo', 15)
  const [esclusi, setEsclusi] = usePreferenza<string[]>('squizz-regia-filoni-esclusi', [])
  const [residui, setResidui] = useState<Residui | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)
  const [altro, setAltro] = useState(false)
  const [conferma, setConferma] = useState<null | 'annulla' | 'azzera'>(null)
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
  }

  async function tv(attivo: boolean) {
    const { error } = await supabase.from('serata').update({ gioco_attivo: attivo ? 'quiz' : null }).eq('id', 1)
    setErrore(error ? error.message : null)
  }

  function avvia() {
    chiama('quiz_avvia_serie', {
      tipo, quante, tempo_s: tempo, durata_s: 10,
      filoni: tipo === 'lore' || tipo === 'misto' ? filoniScelti : null,
    })
  }

  const sullaTv = serata?.gioco_attivo === 'quiz'
  const giusti = risposte.filter((r) => r.corretta)

  return (
    <section className="pannello pannello-largo squizz-regia">
      {/* Riga unica dei comandi */}
      <div className="squizz-comandi">
        <div className="squizz-tipi" role="radiogroup" aria-label="Tipo di domande">
          {(Object.keys(ETICHETTE) as Tipo[]).map((t) => (
            <button key={t} role="radio" aria-checked={tipo === t} className={`squizz-tipo ${tipo === t ? 'scelto' : ''}`}
              onClick={() => setTipo(t)} disabled={inCorso}>
              {ETICHETTE[t]} <small>{residui ? residuiTipo[t] : '…'}</small>
            </button>
          ))}
        </div>
        {(tipo === 'lore' || tipo === 'misto') && (
          <details className="squizz-filoni">
            <summary>{esclusi.length ? `${filoniScelti.length} categorie` : 'Tutte le categorie'} ({residuiFan})</summary>
            <div className="squizz-filoni-lista">
              {Object.entries(FILONI).map(([k, n]) => (
                <label key={k}>
                  <input type="checkbox" checked={!esclusi.includes(k)}
                    onChange={(e) => setEsclusi(e.target.checked ? esclusi.filter((x) => x !== k) : [...esclusi, k])} />
                  {k}. {n} <small>({residui?.lore[k] ?? 0})</small>
                </label>
              ))}
            </div>
          </details>
        )}
        <select value={quante} onChange={(e) => setQuante(Number(e.target.value))} disabled={inCorso} aria-label="Quante domande">
          {QUANTE.map((n) => <option key={n} value={n}>{n === 1 ? '1 domanda' : `${n} domande`}</option>)}
        </select>
        <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))} aria-label="Tempo per rispondere">
          {TEMPI.map((s) => <option key={s} value={s}>⏱ {s} s</option>)}
        </select>
        {inCorso ? (
          <button className="pericolo" disabled={attesa || !serie?.attiva} onClick={() => chiama('quiz_ferma_serie')}
            title="Finisce il round in corso e non ne lancia altri">⏹ Ferma serie</button>
        ) : (
          <button className="primario" disabled={attesa || !residui || residuiTipo[tipo] === 0} onClick={avvia}>▶ Avvia</button>
        )}
        <button className={sullaTv ? 'secondario acceso' : 'secondario'} onClick={() => tv(!sullaTv)} title="Squizz sulla TV">
          📺 {sullaTv ? 'On' : 'Off'}
        </button>
        <button className="secondario squizz-altro" onClick={() => { setAltro(!altro); setConferma(null) }} aria-label="Altre azioni">⋯</button>
      </div>

      {altro && (
        <div className="squizz-altro-riga">
          {conferma === null && (
            <>
              <button className="secondario" disabled={!round || round.stato === 'annullato'} onClick={() => setConferma('annulla')}>
                Annulla la domanda {round ? round.numero : ''}
              </button>
              <button className="secondario" onClick={() => setConferma('azzera')}>Azzera tutto lo Squizz</button>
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
              <button className="pericolo" onClick={() => { setConferma(null); setAltro(false); chiama('quiz_azzera') }}>Sì, azzera tutto</button>
              <button className="secondario" onClick={() => setConferma(null)}>No</button>
            </>
          )}
        </div>
      )}
      {errore && <p className="errore">{errore}</p>}
      {serie?.errore && !serie.attiva && <p className="nota">Serie finita: {serie.errore}</p>}

      {/* Stato del round: domanda sì, risposte e soluzione no */}
      {round && (
        <div className="squizz-stato">
          <div className="squizz-stato-testa">
            <strong>Round {round.numero} · {NOMI_TIPO[round.tipo]}</strong>
            {serie?.attiva && <span className="nota">Serie: {serie.fatte} di {serie.totale}</span>}
            <span className="nota">Risposte: {round.risposte}</span>
            {aperto && <span className={`quiz-conto ${(rimasti ?? 0) <= 5 ? 'urgente' : ''}`}>{rimasti}</span>}
            {!aperto && prossima !== null && <span className="nota">Prossima tra {prossima} s</span>}
            {aperto && (
              <>
                {round.tipo === 'brano' && (
                  <button className="secondario" disabled={attesa} onClick={() => chiama('quiz_riascolta', { round_id: round.id })}>🔁 Riascolta</button>
                )}
                <button className="primario" disabled={attesa} onClick={() => chiama('quiz_chiudi', { round_id: round.id })}>Chiudi ora</button>
              </>
            )}
          </div>
          {round.tipo === 'brano'
            ? <p className="nota">{aperto ? '🎧 Estratto in riproduzione: che brano è?' : '🎧 Indovina il brano'}</p>
            : round.domanda && <DomandaVerso tipo={round.tipo} className="quiz-domanda piccola" testo={round.domanda} />}
          {round.stato === 'chiuso' && (
            <p className="nota">
              {giusti.length
                ? giusti.slice(0, 5).map((r) => `${r.posizione}° ${nomeDi(r.profilo)} ${secondi(r.tempo_ms)} +${r.punti}`).join(' · ')
                : 'Nessuno ci ha preso.'}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
