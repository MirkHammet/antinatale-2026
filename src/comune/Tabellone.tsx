import { colonne, ordineDiGioco, type Incontro, type Torneo } from './torneo'
import './torneo.css'

// Tabellone del torneo a colonne (un turno per colonna), uguale per TV, regia e telefoni.
// onScegli (solo regia): tocchi un giocatore per segnarlo vincitore; onAnnulla toglie il risultato.
export default function Tabellone({ torneo, tv, mio, onScegli, onAnnulla }: {
  torneo: Torneo
  tv?: boolean
  mio?: string | null
  onScegli?: (incontro: Incontro, vincitore: string) => void
  onAnnulla?: (incontro: Incontro) => void
}) {
  const { stato, incontri, prossimo } = torneo
  if (!stato || !stato.edizione) return null
  const ordine = ordineDiGioco(incontri)
  return (
    <div className={`tabellone ${tv ? 'in-tv' : ''}`}>
      {colonne(incontri, stato.turni).map((c) => (
        <div key={c.turno} className="tabellone-colonna">
          <h3 className="anton">{c.nome}</h3>
          <div className="tabellone-incontri">
            {c.incontri.map((i) => (
              <div key={i.id} className={`incontro ${i.bye ? 'bye' : ''} ${prossimo?.id === i.id ? 'prossimo' : ''} ${i.vincitore ? 'deciso' : ''} ${i.posizione === 0 ? 'finalina' : ''}`}>
                {i.posizione === 0 && <small className="etichetta">3° posto</small>}
                {!i.bye && <small className="numero">#{ordine.get(i.id)}</small>}
                <Lato torneo={torneo} incontro={i} id={i.giocatore1} mio={mio} onScegli={onScegli} />
                {!i.bye && <Lato torneo={torneo} incontro={i} id={i.giocatore2} mio={mio} onScegli={onScegli} />}
                {i.bye && <small className="nota-bye">passa il turno (arriva più tardi)</small>}
                {onAnnulla && i.vincitore && !i.bye && (
                  <button className="secondario annulla" onClick={() => onAnnulla(i)}>↩ Annulla</button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// Gironi di qualificazione: classifica (passano i primi 2) e amichevoli di ogni girone.
export function Gironi({ torneo, tv, mio, onScegli, onAnnulla }: {
  torneo: Torneo
  tv?: boolean
  mio?: string | null
  onScegli?: (incontro: Incontro, vincitore: string) => void
  onAnnulla?: (incontro: Incontro) => void
}) {
  const { stato, incontri, classifica, prossimo, giocatori, facce } = torneo
  if (!stato?.gironi) return null
  const ordine = ordineDiGioco(incontri)
  const gironi = [...new Set(classifica.map((r) => r.girone))]
  return (
    <div className={`gironi ${tv ? 'in-tv' : ''}`}>
      {gironi.map((g) => {
        const righe = classifica.filter((r) => r.girone === g)
        const completo = righe[0]?.completo
        return (
          <div key={g} className="girone">
            <h3 className="anton">Girone {g}{completo ? ' ✔' : ''}</h3>
            <ol className="girone-classifica">
              {righe.map((r) => {
                const gi = giocatori.get(r.profilo_id)
                const foto = gi?.foto_path ? facce[gi.foto_path] : undefined
                const passa = completo && r.posizione <= 2
                return (
                  <li key={r.profilo_id} className={`${passa ? 'passa' : ''} ${completo && !passa ? 'fuori' : ''} ${r.profilo_id === mio ? 'mio' : ''}`}>
                    <span className="pos">{r.posizione}</span>
                    {foto ? <img className="faccia" src={foto} alt="" /> : <span className="faccia vuota" aria-hidden="true">😈</span>}
                    <span className="nome">{gi?.nome ?? '?'}</span>
                    {completo && r.pari && <span title="pari: deciso dal sorteggio" aria-label="sorteggio">🎲</span>}
                    <span className="vittorie">{r.vittorie} V</span>
                  </li>
                )
              })}
            </ol>
            <div className="girone-incontri">
              {incontri.filter((i) => i.girone === g).map((i) => (
                <div key={i.id} className={`incontro ${prossimo?.id === i.id ? 'prossimo' : ''} ${i.vincitore ? 'deciso' : ''}`}>
                  <small className="numero">#{ordine.get(i.id)}</small>
                  <Lato torneo={torneo} incontro={i} id={i.giocatore1} mio={mio} onScegli={onScegli} />
                  <Lato torneo={torneo} incontro={i} id={i.giocatore2} mio={mio} onScegli={onScegli} />
                  {onAnnulla && i.vincitore && <button className="secondario annulla" onClick={() => onAnnulla(i)}>↩ Annulla</button>}
                </div>
              ))}
            </div>
          </div>
        )
      })}
      {!tv && <p className="nota gironi-nota">Passano ai quarti i primi 2 di ogni girone (A1-B2, C1-D2, B1-A2, D1-C2). A pari vittorie conta lo scontro diretto, poi il sorteggio 🎲.</p>}
    </div>
  )
}

function Lato({ torneo, incontro, id, mio, onScegli }: {
  torneo: Torneo
  incontro: Incontro
  id: string | null
  mio?: string | null
  onScegli?: (incontro: Incontro, vincitore: string) => void
}) {
  const g = id ? torneo.giocatori.get(id) : undefined
  const foto = g?.foto_path ? torneo.facce[g.foto_path] : undefined
  const esito = !incontro.vincitore || !id ? '' : incontro.vincitore === id ? 'vince' : 'perde'
  const contenuto = (
    <>
      {g ? (foto ? <img className="faccia" src={foto} alt="" /> : <span className="faccia vuota" aria-hidden="true">😈</span>)
        : <span className="faccia vuota" aria-hidden="true">?</span>}
      <span className="nome">{g ? g.nome : 'da decidere'}</span>
      {esito === 'vince' && <span aria-label="vince">🏆</span>}
    </>
  )
  const classe = `lato ${esito} ${id && id === mio ? 'mio' : ''} ${g ? '' : 'vuoto'}`
  const giocabile = onScegli && id && !incontro.bye && !incontro.vincitore && incontro.giocatore1 && incontro.giocatore2
  if (giocabile) {
    return <button className={`${classe} scegli`} onClick={() => onScegli(incontro, id)}>{contenuto}</button>
  }
  return <div className={classe}>{contenuto}</div>
}
