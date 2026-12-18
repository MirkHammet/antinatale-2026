import { formattaTempo } from '../../comune/player'
import { useComando, useStatoPlayer } from './usaPlayer'
import Cursore from './Cursore'
import SelettoreScaletta from './SelettoreScaletta'
import DomandaRecap from '../dita/DomandaRecap'

// Barra sempre visibile in cima alla regia: cosa suona e i tasti essenziali, da qualunque scheda.
export default function MiniPlayer() {
  const stato = useStatoPlayer()
  const { invia, errore } = useComando()
  const avanzamento = stato?.durata_s ? Math.min(1, stato.posizione_s / stato.durata_s) : 0
  let titolo = 'Player spento: doppio clic su "Antinatale Player" sul Mac'
  if (stato) {
    if (stato.media === 'estratto') titolo = '🎧 Estratto dello Squizz'
    else if (stato.titolo) titolo = stato.titolo
    else if (stato.pausa_tra_brani_s != null && stato.prossimo) titolo = `Tra ${stato.pausa_tra_brani_s} s: ${stato.prossimo}`
    else titolo = 'In silenzio'
  }
  return (
    <div className="mini-player">
      <div className="mini-info">
        <strong className={stato ? '' : 'spento'}>{titolo}</strong>
        {stato?.durata_s ? (
          <small>{formattaTempo(stato.posizione_s)} / {formattaTempo(stato.durata_s)}</small>
        ) : null}
        <div className="mini-barra"><div style={{ width: `${avanzamento * 100}%` }} /></div>
      </div>
      <div className="mini-tasti">
        <button className="secondario" onClick={() => invia('precedente')} aria-label="Precedente">⏮</button>
        <button className="primario" onClick={() => invia('play_pausa')} aria-label="Play o pausa">{stato?.in_riproduzione ? '⏸' : '▶'}</button>
        <button className="secondario" onClick={() => invia('prossimo')} aria-label="Prossimo">⏭</button>
      </div>
      <div className="mini-volume">
        <span aria-hidden="true">🔊</span>
        <Cursore max={100} valore={Math.round((stato?.volume ?? 0.8) * 100)} etichetta="Volume" live disabilitato={!stato}
          quandoRilasci={(v) => invia('volume', { valore: v / 100 })} />
        <span className="mini-volume-numero">{stato ? Math.round(stato.volume * 100) : '–'}</span>
      </div>
      <SelettoreScaletta compatto />
      {(errore || stato?.errore) && <p className="errore mini-errore">{errore ?? stato?.errore}</p>}
      <DomandaRecap />
    </div>
  )
}
