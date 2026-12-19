import { useSessione } from '../../../comune/sessione'
import { SchedaGadget, gadgetValido } from '../../../comune/Gadget'
import Tabellone, { Gironi } from '../../../comune/Tabellone'
import { nomeIncontro, useTorneo } from '../../../comune/torneo'

// Torneo del picchiaduro sul telefono: solo lettura. Ti dice quando tocca a te e, se vinci, il gadget.
export default function TorneoOspite() {
  const { profilo } = useSessione()
  const torneo = useTorneo()
  const { stato, incontri, prossimo, giocatori, classifica } = torneo
  const io = profilo?.id ?? null

  if (!stato || !stato.edizione) {
    return <p className="vuoto marker">Il tabellone del torneo non è ancora uscito. Allena il pollice.</p>
  }

  const nome = (id: string | null) => (id ? giocatori.get(id)?.nome ?? '?' : '?')
  const mioProssimo = incontri.find((i) => !i.bye && !i.vincitore && (i.giocatore1 === io || i.giocatore2 === io))
  const mioGirone = classifica.find((r) => r.profilo_id === io)
  const fuoriDalGirone = !!mioGirone && mioGirone.completo && mioGirone.posizione > 2
  const eliminato = fuoriDalGirone || (io && incontri.some((i) => !i.bye && !i.girone && i.vincitore && i.vincitore !== io && (i.giocatore1 === io || i.giocatore2 === io) && i.posizione !== 0))
  const iscritto = incontri.some((i) => i.giocatore1 === io || i.giocatore2 === io)
  const davanti = mioProssimo && prossimo ? incontri.filter((i) => !i.bye && !i.vincitore && i.giocatore1 && i.giocatore2 && precede(i, mioProssimo)).length : 0
  const gadget = stato.primo === io ? gadgetValido(stato.gadget) : null

  let messaggio: string | null = null
  if (stato.primo === io) messaggio = 'SEI IL CAMPIONE DEL PICCHIADURO! 🏆'
  else if (stato.secondo === io && stato.primo) messaggio = 'Secondo posto: finalista, ma sempre perdente. 🥈'
  else if (stato.terzo === io) messaggio = 'Terzo posto! Bronzo e dignità (poca). 🥉'
  else if (mioProssimo && prossimo?.id === mioProssimo.id) {
    messaggio = `TOCCA A TE! ${nome(mioProssimo.giocatore1 === io ? mioProssimo.giocatore2 : mioProssimo.giocatore1)} ti aspetta al Mac.`
  } else if (mioProssimo && mioProssimo.giocatore1 && mioProssimo.giocatore2) {
    messaggio = `${nomeIncontro(mioProssimo, stato.turni)} contro ${nome(mioProssimo.giocatore1 === io ? mioProssimo.giocatore2 : mioProssimo.giocatore1)}: prima di te ${davanti === 1 ? 'c’è 1 incontro' : `ci sono ${davanti} incontri`}.`
  } else if (mioProssimo) messaggio = 'Aspetti di sapere contro chi giochi: stanno ancora menando.'
  else if (fuoriDalGirone) messaggio = `Eliminato nel girone ${mioGirone!.girone}. Consolati con una birra e tifa contro qualcuno.`
  else if (mioGirone && !mioGirone.completo) messaggio = `Hai finito le amichevoli del girone ${mioGirone.girone}: aspetta gli altri per sapere se passi.`
  else if (eliminato) messaggio = 'Sei fuori. Consolati con una birra e tifa contro qualcuno.'
  else if (!iscritto) messaggio = 'Non sei nel tabellone: guarda gli altri menarsi.'

  return (
    <section className="torneo-ospite" style={{ display: 'grid', gap: 12 }}>
      <h2 className="sezione">Torneo del picchiaduro</h2>
      {messaggio && <p className="marker" style={mioProssimo && prossimo?.id === mioProssimo.id ? { color: 'var(--oro)', fontSize: '1.3rem' } : undefined}>{messaggio}</p>}
      {gadget && <SchedaGadget gadget={gadget} titolo="Hai vinto: chiedilo a Mirko" />}
      <Gironi torneo={torneo} mio={io} />
      <Tabellone torneo={torneo} mio={io} />
    </section>
  )
}

function precede(a: { turno: number; posizione: number }, b: { turno: number; posizione: number }) {
  return a.turno < b.turno || (a.turno === b.turno && a.posizione < b.posizione)
}
