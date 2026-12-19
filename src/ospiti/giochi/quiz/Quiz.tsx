import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../../comune/supabase'
import { useSessione } from '../../../comune/sessione'
import {
  LETTERE, NOMI_TIPO, nomeDi, secondi, useClassificaQuiz, useEsitoQuiz, usePreferenza, useProssimaTra, useRoundQuiz, useSerieQuiz,
  type RispostaQuiz, type RoundQuiz, type SoluzioneQuiz,
} from '../../../comune/quiz'
import DomandaVerso from '../../../comune/DomandaVerso'
import '../../../comune/quiz.css'
import { SchedaGadget, gadgetValido } from '../../../comune/Gadget'

// Squizz lato ospite. Durante un round (e subito dopo, per vedere com'è andata) il quiz occupa tutto lo schermo,
// sopra le barre dell'app, senza scroll: domanda e 4 risposte sempre visibili.
// Due preferenze per giocatore, salvate sul telefono: modalità telecomando (solo A B C D, si legge sulla TV)
// e doppio tocco (il primo tocco seleziona, il secondo conferma).
// Il tempo lo misura il telefono dalla comparsa delle risposte al tocco che conferma, così la rete non penalizza nessuno.
export default function Quiz() {
  const { profilo } = useSessione()
  const { round, soluzione, risposte, pronto } = useRoundQuiz()
  const serie = useSerieQuiz()
  const classifica = useClassificaQuiz(20)
  const esito = useEsitoQuiz()
  const [chiusoDa, setChiusoDa] = useState<number | null>(null)
  const mia = risposte.find((r) => r.profilo_id === profilo?.id) ?? null

  // Lo schermo pieno resta su dopo la chiusura se c'è una serie in corso o se il round è appena finito.
  const recente = !!round?.chiuso_il && Date.now() - new Date(round.chiuso_il).getTime() < 3 * 60_000
  const pieno = !!round && round.stato !== 'annullato' && chiusoDa !== round.id
    && (round.stato === 'aperto' || !!serie?.attiva || recente)

  if (!pronto) return <p className="vuoto">Carico...</p>

  const vinto = !!esito?.concluso && esito.vincitore_id === profilo?.id
  const gadget = gadgetValido(esito?.gadget)
  return (
    <div className="quiz">
      {esito?.concluso && (
        <div className={`quiz-esito ${vinto ? 'mio' : ''}`} role="status">
          <h2 className="sezione" style={{ margin: 0 }}>{vinto ? 'Hai vinto lo Squizz!' : 'Squizz finito'}</h2>
          <p className="marker">
            {vinto ? 'Sei il più fan di tutti, sfigato.' : `Vince ${esito.vincitore ? nomeDi(esito.vincitore) : '?'}`} con {esito.punti_vincitore} punti
            {esito.sorteggiato ? ` (sorteggiato tra ${esito.pari_merito} a pari merito)` : ''}.
          </p>
          {gadget && <SchedaGadget gadget={gadget} titolo={vinto ? 'Il tuo gadget: ritiralo dalla regia' : 'Si porta a casa'} />}
        </div>
      )}

      {pieno && round && (
        <SchermoPieno round={round} soluzione={soluzione} risposte={risposte} mia={mia}
          prossimaSerie={serie} onChiudi={() => setChiusoDa(round.id)} />
      )}

      {!round && !esito?.concluso && <p className="vuoto marker">Lo Squizz non è ancora partito. Tieni il telefono in mano e le chiappe aperte.</p>}

      {round && !pieno && (
        <div className="scheda quiz-attesa">
          <p className="marker">Ultimo round: {round.numero} · {NOMI_TIPO[round.tipo]}</p>
          <button className="secondario" onClick={() => setChiusoDa(null)}>Rivedi com’è andata</button>
          <p className="nota">Quando parte il prossimo round, lo Squizz si apre a tutto schermo da solo.</p>
        </div>
      )}

      <Impostazioni />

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

function usaTelecomando() { return usePreferenza<boolean>('squizz-telecomando', false) }
function usaDoppioTocco() { return usePreferenza<boolean>('squizz-doppio-tocco', false) }

// Le due levette, uguali nella pagina e nello schermo pieno.
function Impostazioni({ compatte }: { compatte?: boolean }) {
  const [telecomando, setTelecomando] = usaTelecomando()
  const [doppio, setDoppio] = usaDoppioTocco()
  return (
    <div className={`squizz-levette ${compatte ? 'compatte' : ''}`}>
      <button className={telecomando ? 'acceso' : ''} aria-pressed={telecomando} onClick={() => setTelecomando(!telecomando)}>
        📺 {compatte ? 'Telecomando' : 'Telecomando (leggo sulla TV)'}
      </button>
      <button className={doppio ? 'acceso' : ''} aria-pressed={doppio} onClick={() => setDoppio(!doppio)}>
        ✌️ {compatte ? 'Doppio tocco' : 'Doppio tocco per confermare'}
      </button>
    </div>
  )
}

function SchermoPieno({ round, soluzione, risposte, mia, prossimaSerie, onChiudi }: {
  round: RoundQuiz
  soluzione: SoluzioneQuiz | null
  risposte: RispostaQuiz[]
  mia: RispostaQuiz | null
  prossimaSerie: ReturnType<typeof useSerieQuiz>
  onChiudi: () => void
}) {
  const prossima = useProssimaTra(round, prossimaSerie)

  // Niente scroll della pagina sotto mentre lo Squizz è a tutto schermo.
  useEffect(() => {
    const prima = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prima }
  }, [])

  // Portale sul body: .contenuto crea un contesto di sovrapposizione e terrebbe lo Squizz sotto le barre.
  return createPortal(
    <div className="squizz-pieno" role="dialog" aria-label="Squizz">
      {round.stato === 'aperto' && !mia && <Domanda key={round.id} round={round} />}

      {round.stato === 'aperto' && mia && (
        <>
          <Testa round={round} />
          <div className="squizz-pieno-centro">
            <p className="marker">Risposta {LETTERE[mia.scelta]} inviata in {secondi(mia.tempo_ms)}</p>
            <p className={`squizz-mia o${mia.scelta}`}><span className="lettera">{LETTERE[mia.scelta]}</span>{round.opzioni[mia.scelta]}</p>
            <p className="nota">Hanno risposto in {round.risposte}. Aspetta la chiusura del round per sapere se hai culo.</p>
          </div>
        </>
      )}

      {round.stato === 'chiuso' && (
        <>
          <Testa round={round} destra={prossima !== null ? `Prossima tra ${prossima}` : undefined} />
          <div className="squizz-pieno-esito">
            <p className={`squizz-verdetto ${mia?.corretta ? 'ok' : 'errore'}`}>
              {!mia && 'Non hai risposto. Dormivi?'}
              {mia && mia.corretta && `Giusto! ${mia.posizione}° in ${secondi(mia.tempo_ms)}: +${mia.punti} punti`}
              {mia && mia.corretta === false && 'Sbagliato. Zero punti e tanta vergogna.'}
            </p>
            {round.tipo !== 'brano' && round.domanda && (
              <DomandaVerso tipo={round.tipo} className="quiz-domanda piccola" testo={round.domanda} />
            )}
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
            <ul className="quiz-tempi">
              {risposte.filter((r) => r.corretta).slice(0, 5).map((r) => (
                <li key={r.profilo_id}>
                  <span>{r.posizione}° {nomeDi(r.profilo)}</span>
                  <span>{secondi(r.tempo_ms)} · +{r.punti}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="squizz-pieno-piede">
            <Impostazioni compatte />
            <button className="secondario" onClick={onChiudi}>✕ Chiudi</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}

function Testa({ round, conto, destra }: { round: RoundQuiz; conto?: number; destra?: string }) {
  return (
    <div className="squizz-pieno-testa">
      <span className="anton">Round {round.numero} · {NOMI_TIPO[round.tipo]}</span>
      {conto !== undefined && <span className={`quiz-conto ${conto <= 5 ? 'urgente' : ''}`}>{conto}</span>}
      {destra && <span className="anton squizz-prossima">{destra}</span>}
    </div>
  )
}

function Domanda({ round }: { round: RoundQuiz }) {
  const [telecomando] = usaTelecomando()
  const [doppio] = usaDoppioTocco()
  const inizio = useRef<number | null>(null)
  const durataMs = new Date(round.scade_il).getTime() - new Date(round.aperto_il).getTime()
  const [rimasti, setRimasti] = useState(Math.ceil(durataMs / 1000))
  const [selezione, setSelezione] = useState<number | null>(null)
  const [inviando, setInviando] = useState<number | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const giaInviato = useRef(false)

  // Il cronometro parte al primo frame disegnato con le risposte (o quando lo schermo torna visibile).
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

  async function invia(scelta: number) {
    if (giaInviato.current) return
    giaInviato.current = true
    const tempo = Math.round(performance.now() - (inizio.current ?? performance.now()))
    navigator.vibrate?.(30)
    setInviando(scelta)
    const { error } = await supabase.rpc('quiz_rispondi', { round_id: round.id, scelta, tempo_ms: tempo })
    if (error) {
      setErrore(error.message)
      setInviando(null)
      giaInviato.current = false
    }
  }

  function tocca(i: number) {
    if (inviando !== null) return
    if (doppio && selezione !== i) {
      navigator.vibrate?.(10)
      setSelezione(i)
      return
    }
    invia(i)
  }

  return (
    <>
      <Testa round={round} conto={rimasti} />
      {!telecomando && (
        <div className="squizz-pieno-domanda">
          {round.tipo === 'brano'
            ? <p className="marker quiz-domanda">🎧 Ascolta l’estratto! Che brano è?</p>
            : <DomandaVerso tipo={round.tipo} className={`quiz-domanda ${round.tipo}`} testo={round.domanda ?? ''} />}
        </div>
      )}
      <ol className={`squizz-tasti ${telecomando ? 'telecomando' : ''}`}>
        {round.opzioni.map((o, i) => (
          <li key={i}>
            <button
              className={`quiz-opzione o${i} ${selezione === i ? 'selezionata' : ''} ${inviando === i ? 'scelta' : ''} ${o.length > 45 ? 'lunga' : ''}`}
              disabled={inviando !== null && inviando !== i}
              onClick={() => tocca(i)}>
              <span className="lettera">{LETTERE[i]}</span>
              {!telecomando && <span className="testo">{o}</span>}
            </button>
          </li>
        ))}
      </ol>
      <div className="squizz-pieno-piede">
        {errore
          ? <p className="errore">{errore}</p>
          : <p className="nota">{doppio
            ? (selezione === null ? 'Doppio tocco: tocca una risposta per selezionarla.' : `Tocca di nuovo ${LETTERE[selezione]} per confermare.`)
            : 'Il primo tocco vale come risposta.'}</p>}
        <Impostazioni compatte />
      </div>
    </>
  )
}
