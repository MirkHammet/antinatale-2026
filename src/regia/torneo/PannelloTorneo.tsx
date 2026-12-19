import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import { ARRIVI, type Arrivo } from '../../comune/presenze'
import { avviaSpettacolo, chiudiSpettacolo } from '../../comune/spettacoli'
import { SchedaGadget, gadgetValido } from '../../comune/Gadget'
import Tabellone, { Gironi } from '../../comune/Tabellone'
import { nomeIncontro, ordineDiGioco, useTorneo, type Incontro, type Torneo } from '../../comune/torneo'
import './torneo.css'

type Iscritto = { id: string; nome: string; arrivo: Arrivo | null; iscritto: boolean }

// Scheda 🥊 Torneo: iscritti, abbinamenti, vincitori degli incontri, podio con punti e gadget, tabellone sulla TV.
export default function PannelloTorneo() {
  const torneo = useTorneo()
  const serata = useSerata()
  const [errore, setErrore] = useState<string | null>(null)
  const [conferma, setConferma] = useState<string | null>(null)
  const { stato, incontri, prossimo, giocatori } = torneo
  const inOnda = serata?.gioco_attivo === 'torneo'
  const risultati = incontri.some((i) => !i.bye && i.vincitore)

  // conferma a due tocchi: scade da sola dopo 4 secondi
  useEffect(() => {
    if (!conferma) return
    const t = setTimeout(() => setConferma(null), 4000)
    return () => clearTimeout(t)
  }, [conferma])

  async function rpc(nome: string, args: Record<string, unknown>) {
    setErrore(null)
    const { error } = await supabase.rpc(nome, args)
    if (error) setErrore(error.message)
    torneo.ricarica()
  }

  function genera() {
    if (risultati && conferma !== 'genera') {
      setConferma('genera')
      return
    }
    setConferma(null)
    rpc('torneo_genera', { p_forza: risultati })
  }

  function annulla(i: Incontro) {
    const chiave = `annulla-${i.id}`
    if (conferma !== chiave) {
      setConferma(chiave)
      setErrore(`Tocca di nuovo "↩ Annulla" per togliere il risultato dell'incontro #${ordineDiGioco(incontri).get(i.id)}.`)
      return
    }
    setConferma(null)
    rpc('torneo_vince', { p_incontro: i.id, p_vincitore: null })
  }

  const scegli = (i: Incontro, vincitore: string) => rpc('torneo_vince', { p_incontro: i.id, p_vincitore: vincitore })

  return (
    <>
      <section className="pannello pannello-largo">
        <div className="riga spazio a-capo">
          <h2 className="sezione">🥊 Torneo del picchiaduro</h2>
          {inOnda ? (
            <button className="pericolo" onClick={async () => setErrore(await chiudiSpettacolo())}>✖ Togli dalla TV</button>
          ) : (
            <button className="primario" disabled={!stato?.edizione} onClick={async () => setErrore(await avviaSpettacolo('torneo'))}>
              📺 Mostra sulla TV
            </button>
          )}
        </div>
        {errore && <p className="errore">{errore}</p>}
        {stato?.edizione ? (
          <Prossimo torneo={torneo} scegli={scegli} />
        ) : (
          <p className="nota">Il tabellone non c’è ancora: controlla gli iscritti qui sotto e tocca “Genera abbinamenti”.</p>
        )}
        <Esito torneo={torneo} />
        {stato?.edizione ? (
          <>
            <Gironi torneo={torneo} onScegli={scegli} onAnnulla={annulla} />
            <Tabellone torneo={torneo} onScegli={scegli} onAnnulla={annulla} />
          </>
        ) : null}
        {stato?.edizione ? (
          <p className="nota">
            Tocca il nome di chi ha vinto, in qualunque incontro pronto (non serve seguire l’ordine). I turni dopo si
            riempiono da soli; un risultato si annulla solo finché l’incontro dopo non è stato giocato. {prossimo ? '' : giocatori.size ? 'Nessun incontro da giocare adesso.' : ''}
          </p>
        ) : null}
      </section>
      <Iscritti risultati={risultati} edizione={stato?.edizione ?? 0} conferma={conferma === 'genera'} genera={genera} setErrore={setErrore} />
    </>
  )
}

function Prossimo({ torneo, scegli }: { torneo: Torneo; scegli: (i: Incontro, v: string) => void }) {
  const { prossimo, stato, giocatori, facce, incontri } = torneo
  if (!prossimo || !stato) return null
  const numero = ordineDiGioco(incontri).get(prossimo.id)
  const totale = incontri.filter((i) => !i.bye).length
  return (
    <div className="torneo-prossimo">
      <p className="marker">Prossimo: incontro #{numero} di {totale} · {nomeIncontro(prossimo, stato.turni)}</p>
      <div className="torneo-sfida">
        {[prossimo.giocatore1!, prossimo.giocatore2!].map((id, n) => {
          const g = giocatori.get(id)
          const foto = g?.foto_path ? facce[g.foto_path] : undefined
          return (
            <div key={id} className="torneo-sfida-lato">
              {n === 1 && <span className="torneo-vs">VS</span>}
              <button className="primario grande torneo-vince" onClick={() => scegli(prossimo, id)}>
                {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">😈</span>}
                Vince {g?.nome ?? '?'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Esito({ torneo }: { torneo: Torneo }) {
  const { stato, giocatori } = torneo
  if (!stato?.primo) return null
  const g = gadgetValido(stato.gadget)
  const nome = (id: string | null) => (id ? giocatori.get(id)?.nome ?? '?' : '—')
  return (
    <div className="torneo-esito">
      <div className="torneo-podio">
        <div><span className="pos">1°</span><strong>{nome(stato.primo)}</strong></div>
        <div><span className="pos">2°</span>{nome(stato.secondo)}</div>
        <div><span className="pos">3°</span>{stato.terzo ? nome(stato.terzo) : 'manca la finale per il 3° posto'}</div>
      </div>
      <p className="nota">
        {stato.concluso
          ? 'Torneo chiuso: punti scritti nell’Analità (colonna Torneo). Annullando un risultato del podio si tolgono anche quelli.'
          : 'I punti arrivano quando c’è anche il 3° posto.'}
      </p>
      {g && <SchedaGadget gadget={g} titolo={`Gadget per ${nome(stato.primo)}: consegnalo!`} />}
      {!g && stato.gadget_esaurito && <p className="nota">Pila dei gadget esaurita: al campione solo gloria e punti.</p>}
    </div>
  )
}

function Iscritti({ risultati, edizione, conferma, genera, setErrore }: {
  risultati: boolean
  edizione: number
  conferma: boolean
  genera: () => void
  setErrore: (e: string | null) => void
}) {
  const [lista, setLista] = useState<Iscritto[]>([])
  const carica = useCallback(async () => {
    const [p, pr, i] = await Promise.all([
      supabase.from('profili').select('id, nome'),
      supabase.from('presenze').select('profilo_id, partecipa, arrivo').eq('partecipa', true),
      supabase.from('torneo_iscritti').select('profilo_id, iscritto'),
    ])
    const nomi = new Map(((p.data ?? []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome]))
    const eccezioni = new Map(((i.data ?? []) as { profilo_id: string; iscritto: boolean }[]).map((x) => [x.profilo_id, x.iscritto]))
    const ordine = (a: Arrivo | null) => ARRIVI.findIndex((x) => x.id === a)
    setLista(((pr.data ?? []) as { profilo_id: string; arrivo: Arrivo | null }[])
      .map((x) => ({ id: x.profilo_id, nome: nomi.get(x.profilo_id) ?? '?', arrivo: x.arrivo, iscritto: eccezioni.get(x.profilo_id) ?? true }))
      .sort((a, b) => ordine(a.arrivo) - ordine(b.arrivo) || a.nome.localeCompare(b.nome, 'it')))
  }, [])
  useRicaricaSu(['torneo_iscritti', 'presenze'], carica)

  async function cambia(r: Iscritto) {
    const { error } = await supabase.rpc('torneo_iscrivi', { p_profilo: r.id, p_iscritto: !r.iscritto })
    setErrore(error?.message ?? null)
    carica()
  }

  const quanti = lista.filter((r) => r.iscritto).length
  return (
    <section className="pannello pannello-largo">
      <div className="riga spazio a-capo">
        <h2 className="sezione">Iscritti ({quanti})</h2>
        <button className={conferma ? 'pericolo grande' : 'primario grande'} disabled={quanti < 2} onClick={genera}>
          {conferma ? 'Sicuro? Tocca di nuovo: risultati, punti e gadget del torneo si azzerano'
            : edizione ? (risultati ? '🔁 Rifai il tabellone da capo' : '🔁 Rigenera gli abbinamenti') : '🎲 Genera abbinamenti'}
        </button>
      </div>
      <p className="nota">
        Tutti i partecipanti, in ordine di arrivo. {quanti > 8
          ? 'Con più di 8 iscritti si parte con 4 gironi di amichevoli (i gironi si riempiono in ordine di arrivo, chi arriva dopo cena sta nell’ultimo) e ai quarti passano i primi 2 di ogni girone.'
          : 'Chi arriva dall’inizio gioca i primi incontri, chi arriva dopo gioca più tardi.'} Togliere o aggiungere qualcuno vale dal prossimo “Genera”.
      </p>
      <div className="torneo-iscritti">
        {lista.map((r) => (
          <button key={r.id} className={r.iscritto ? 'attivo' : ''} onClick={() => cambia(r)}>
            {r.iscritto ? '✅' : '⬜'} {r.nome} · {ARRIVI.find((a) => a.id === r.arrivo)?.breve ?? '?'}
          </button>
        ))}
      </div>
    </section>
  )
}
