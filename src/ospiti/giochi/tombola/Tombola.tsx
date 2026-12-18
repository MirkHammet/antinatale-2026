import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../../comune/supabase'
import { useSessione } from '../../../comune/sessione'
import {
  ICONE_CATEGORIA, NOME_PREMIO, TESTO_STATO, TIPI_PREMIO, nomeDi, ora, useNuoviPremi, useTombola,
  type Casella, type Premio,
} from '../../../comune/tombola'
import { SchedaGadget, gadgetValido, nomeGadget } from '../../../comune/Gadget'
import './tombola.css'

// Tombola Antinatale lato ospite: cartella 3×5, si segna da sé toccando la casella.
// Toccare una casella segnata chiede conferma prima di toglierla.
export default function Tombola() {
  const { profilo } = useSessione()
  const { stato, valori, premi, registro, caricato } = useTombola()
  const [cartella, setCartella] = useState<Casella[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [daTogliere, setDaTogliere] = useState<number | null>(null)
  const [avviso, setAvviso] = useState<{ testo: string; mio: boolean } | null>(null)
  const [spiegazioni, setSpiegazioni] = useState(false)
  const timerAvviso = useRef<number>(0)

  const partita = stato?.partita
  const consegnate = !!stato?.cartelle_consegnate
  const caricaCartella = useCallback(async () => {
    if (!partita) return
    if (!consegnate) {
      setCartella(null)
      return
    }
    const { data, error } = await supabase.rpc('tombola_mia_cartella')
    if (error) setErrore(error.message)
    else {
      setErrore(null)
      setCartella(data as Casella[])
    }
  }, [partita, consegnate])
  useEffect(() => {
    caricaCartella()
  }, [caricaCartella])

  const mostra = useCallback((testo: string, mio: boolean) => {
    setAvviso({ testo, mio })
    window.clearTimeout(timerAvviso.current)
    timerAvviso.current = window.setTimeout(() => setAvviso(null), 6000)
    if (mio && 'vibrate' in navigator) navigator.vibrate?.([120, 60, 120, 60, 300])
  }, [])

  useNuoviPremi(premi, caricato, (p: Premio) => {
    const mio = p.profilo_id === profilo?.id
    const g = gadgetValido(p.gadget)
    const premio = NOME_PREMIO[p.tipo].toUpperCase()
    mostra(mio
      ? `${premio}! Hai vinto ${p.punti} punti${g ? ` e ${nomeGadget(g)}` : ''}`
      : `${premio} per ${nomeDi(p.profili)}!${g ? ` Si porta a casa ${nomeGadget(g)}.` : ''}`, mio)
  })

  async function tocca(c: Casella) {
    if (stato?.stato !== 'in_corso') {
      setErrore(stato?.stato === 'finita' ? 'La Trombola è finita.' : 'Aspetta che la regia avvii la Trombola.')
      return
    }
    const segna = !c.segnata_il
    if (!segna && daTogliere !== c.posizione) {
      setDaTogliere(c.posizione)
      return
    }
    setDaTogliere(null)
    const prima = cartella
    setCartella((cs) => cs?.map((x) => (x.posizione === c.posizione ? { ...x, segnata_il: segna ? new Date().toISOString() : null } : x)) ?? null)
    const { error } = await supabase.rpc('tombola_segna', { p_posizione: c.posizione, p_segnata: segna })
    if (error) {
      setCartella(prima)
      setErrore(error.message)
    } else {
      setErrore(null)
    }
  }

  // Togli la richiesta di conferma dopo qualche secondo.
  useEffect(() => {
    if (daTogliere === null) return
    const t = window.setTimeout(() => setDaTogliere(null), 3500)
    return () => window.clearTimeout(t)
  }, [daTogliere])

  if (!stato) return <p className="vuoto">Carico la Trombola...</p>
  if (!stato.cartelle_consegnate) {
    return (
      <div className="tombola">
        <h2 className="sezione">Trombola Antinatale</h2>
        <p className="vuoto marker">Quando Babbo Anale ti scarafferà la cartella (insieme agli 8 metri di torrone), apparirà qui.</p>
      </div>
    )
  }

  const segnate = cartella?.filter((c) => c.segnata_il).length ?? 0
  const conSpiegazione = cartella?.filter((c) => c.dettaglio) ?? []
  const miei = premi.filter((p) => p.profilo_id === profilo?.id && gadgetValido(p.gadget))

  return (
    <div className="tombola">
      <h2 className="sezione">Trombola Antinatale</h2>
      <p className={`tombola-stato ${stato.stato}`}>{TESTO_STATO[stato.stato]}</p>

      <div className="tombola-premi">
        {TIPI_PREMIO.map((t) => {
          const v = valori.find((x) => x.tipo === t)
          const p = premi.find((x) => x.tipo === t)
          return (
            <div key={t} className={`premio ${p ? 'vinto' : ''} ${p && p.profilo_id === profilo?.id ? 'mio' : ''}`}>
              <strong>{NOME_PREMIO[t]}</strong>
              <small>{p ? nomeDi(p.profili) : `${v?.punti ?? '?'} punti${v?.gadget ? ' + 🎁' : ''}`}</small>
            </div>
          )
        })}
      </div>

      {errore && <p className="errore">{errore}</p>}

      {miei.length > 0 && (
        <div className="tombola-gadget">
          {miei.map((p) => (
            <SchedaGadget key={p.tipo} gadget={p.gadget!} titolo={`Hai vinto con ${NOME_PREMIO[p.tipo]}: ritiralo dalla regia`} />
          ))}
        </div>
      )}

      {cartella && (
        <>
          <div className="cartella" role="grid" aria-label="La tua cartella">
            {cartella.map((c) => (
              <button
                key={c.posizione}
                className={`casella ${c.segnata_il ? 'segnata' : ''} ${daTogliere === c.posizione ? 'conferma' : ''}`}
                onClick={() => tocca(c)}
                aria-pressed={!!c.segnata_il}
              >
                <span className="cat" aria-hidden="true">{ICONE_CATEGORIA[c.categoria]}</span>
                <span className="voce">{daTogliere === c.posizione ? 'Togli?' : c.testo}</span>
                {c.segnata_il && <span className="timbro" aria-hidden="true">X</span>}
              </button>
            ))}
          </div>
          <p className="nota">
            {segnate}/15 segnate. Tocca una casella quando succede; il registro è pubblico, chi bara viene sputtanato.
          </p>
          {conSpiegazione.length > 0 && (
            <>
              <button className="secondario piccolo-btn" onClick={() => setSpiegazioni(!spiegazioni)}>
                {spiegazioni ? 'Nascondi le regole delle voci' : 'Regole delle voci'}
              </button>
              {spiegazioni && (
                <ul className="spiegazioni">
                  {conSpiegazione.map((c) => <li key={c.posizione}><strong>{c.testo}</strong>: {c.dettaglio}</li>)}
                </ul>
              )}
            </>
          )}
        </>
      )}

      <h3 className="album-titolo">Registro pubblico</h3>
      {premi.length > 0 && (
        <ul className="registro-tombola">
          {premi.map((p) => {
            const g = gadgetValido(p.gadget)
            return (
              <li key={p.tipo} className={p.profilo_id === profilo?.id ? 'mio' : ''}>
                <span className="ora">{ora(p.creato_il)}</span>
                <span>
                  🏆 <strong>{nomeDi(p.profili)}</strong> fa {NOME_PREMIO[p.tipo]}: +{p.punti} punti
                  {g && <> e 🎁 {nomeGadget(g)}</>}
                  {p.gadget_esaurito && <> (gadget finiti)</>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {registro.length === 0 ? (
        <p className="nota">Ancora nessuna casella segnata.</p>
      ) : (
        <ul className="registro-tombola">
          {registro.map((r) => (
            <li key={`${r.profilo_id}-${r.posizione}`} className={r.profilo_id === profilo?.id ? 'mio' : ''}>
              <span className="ora">{ora(r.segnata_il)}</span>
              <span><strong>{nomeDi(r.profili)}</strong> segna {ICONE_CATEGORIA[r.tombola_voci?.categoria ?? '']} {r.tombola_voci?.testo}</span>
            </li>
          ))}
        </ul>
      )}

      {avviso && <div className={`avviso tombola-avviso ${avviso.mio ? 'mio' : ''}`} role="status">{avviso.testo}</div>}
    </div>
  )
}
