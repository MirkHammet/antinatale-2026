import { SchedaGadget, gadgetValido } from '../../comune/Gadget'
import Tabellone, { Gironi } from '../../comune/Tabellone'
import { nomeIncontro, ordineDiGioco, qualificazioniFinite, useTorneo, type Torneo } from '../../comune/torneo'
import '../../comune/quiz.css'
import './torneo-tv.css'

// Schermata TV del torneo del picchiaduro (spettacolo 'torneo'): prossimo incontro in alto, tabellone sotto con le facce,
// in diretta. Finito il torneo (podio completo), festa del campione con il gadget vinto.
export default function SchermoTorneo() {
  const torneo = useTorneo()
  const { stato, prossimo, giocatori, facce, incontri } = torneo

  if (!stato || !stato.edizione) {
    return (
      <div className="tv-torneo">
        <h1 className="titolo-bangers tv-torneo-titolo">TORNEO DEL PICCHIADURO</h1>
        <p className="marker tv-torneo-sotto">Il tabellone sta per uscire. Scaldate i pollici, segaioli.</p>
      </div>
    )
  }
  if (stato.concluso) return <Campione torneo={torneo} />

  const faccia = (id: string | null) => {
    const g = id ? giocatori.get(id) : undefined
    const foto = g?.foto_path ? facce[g.foto_path] : undefined
    return (
      <div className="torneo-sfidante">
        {foto ? <img src={foto} alt="" /> : <span className="vuota" aria-hidden="true">😈</span>}
        <span className="nome">{g?.nome ?? '?'}</span>
      </div>
    )
  }
  return (
    <div className="tv-torneo">
      <div className="tv-torneo-testa">
        <span className="titolo-bangers">TORNEO DEL PICCHIADURO</span>
        {prossimo ? (
          <div className="tv-torneo-prossimo">
            <span className="marker">
              Tocca a: incontro #{ordineDiGioco(incontri).get(prossimo.id)} · {nomeIncontro(prossimo, stato.turni)}
            </span>
            <div className="torneo-sfida">{faccia(prossimo.giocatore1)}<span className="torneo-vs">VS</span>{faccia(prossimo.giocatore2)}</div>
          </div>
        ) : stato.primo ? (
          <span className="marker tv-torneo-sotto">Abbiamo un campione! Manca solo il 3° posto.</span>
        ) : null}
      </div>
      <div className="tv-torneo-tabellone">
        {qualificazioniFinite(incontri) ? <Tabellone torneo={torneo} tv /> : <Gironi torneo={torneo} tv />}
      </div>
    </div>
  )
}

function Campione({ torneo }: { torneo: Torneo }) {
  const { stato, giocatori, facce } = torneo
  const g = stato?.primo ? giocatori.get(stato.primo) : undefined
  const foto = g?.foto_path ? facce[g.foto_path] : undefined
  const gadget = gadgetValido(stato?.gadget)
  const nome = (id: string | null | undefined) => (id ? giocatori.get(id)?.nome ?? '?' : '—')
  return (
    <div className="tv-squizz-fine tv-torneo-fine">
      <h1 className="titolo-bangers">CAMPIONE DEL PICCHIADURO!</h1>
      <div className="tv-squizz-vince">
        <div className="tv-squizz-vincitore">
          {foto ? <img src={foto} alt="" /> : <span className="vuota" aria-hidden="true">😈</span>}
          <span className="nome">{g?.nome ?? '?'}</span>
          <span className="marker">Ha menato più forte di tutti</span>
        </div>
        {gadget && <SchedaGadget gadget={gadget} grande titolo="Vince" />}
        {!gadget && stato?.gadget_esaurito && <p className="marker">Gadget finiti: solo gloria e punti in Analità.</p>}
      </div>
      <div className="tv-torneo-podio">
        <div className="p1"><span>1°</span>{nome(stato?.primo)}</div>
        <div><span>2°</span>{nome(stato?.secondo)}</div>
        <div><span>3°</span>{nome(stato?.terzo)}</div>
      </div>
    </div>
  )
}
