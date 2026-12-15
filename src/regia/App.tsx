import { SchermoAccesso, useSessione } from '../comune/sessione'
import PannelloVoto from './PannelloVoto'
import PuntiManuali from './PuntiManuali'
import { PANNELLI_REGIA } from './giochi/registro'

// App di regia: separata dall'app ospiti, accessibile solo ai profili staff.
// I sotto task aggiungono qui i loro pannelli (player, tombola, quiz, ruota).
export default function App() {
  const { sessione, profilo, esci } = useSessione()
  if (!sessione) return <SchermoAccesso sottotitolo="STAFF ONLY · regia" />
  if (!profilo) return <div className="schermo-centrale"><p className="marker">Carico...</p></div>
  if (profilo.ruolo !== 'staff') {
    return (
      <div className="schermo-centrale">
        <div className="scheda accesso">
          <p className="marker">STAFF ONLY. Qui non si entra, pellegrino.</p>
          <button className="secondario" onClick={esci}>Esci</button>
        </div>
      </div>
    )
  }
  return (
    <div className="regia">
      <header className="regia-testa">
        <span className="titolo-bangers piccolo">REGIA</span>
        <button className="secondario" onClick={esci}>Esci</button>
      </header>
      <div className="pannelli">
        <PannelloVoto />
        <PuntiManuali />
        {PANNELLI_REGIA.map((p) => <p.Componente key={p.id} />)}
      </div>
    </div>
  )
}
