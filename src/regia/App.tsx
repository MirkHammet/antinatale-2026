import { useEffect, useState } from 'react'
import { SchermoAccesso, useSessione } from '../comune/sessione'
import PannelloVoto from './PannelloVoto'
import PuntiManuali from './PuntiManuali'
import MiniPlayer from './player/MiniPlayer'
import { PANNELLI_REGIA, type PannelloRegia } from './giochi/registro'

function VotoEPunti() {
  return (
    <>
      <PannelloVoto />
      <PuntiManuali />
    </>
  )
}

// Schede della regia: i pannelli registrati dai sotto task (player, scaletta, giochi) più voto e punti.
const SCHEDE: PannelloRegia[] = [...PANNELLI_REGIA, { id: 'voto', nome: 'Voto e punti', emoji: '🗳️', Componente: VotoEPunti }]

function schedaDaHash(): string {
  // #ingresso=<codice> arriva dal QR dei biglietti: apre la scheda Ingresso
  const h = window.location.hash.replace('#', '').split('=')[0]
  return SCHEDE.find((s) => s.id === h)?.id ?? SCHEDE[0].id
}

// App di regia: separata dall'app ospiti, accessibile solo ai profili staff. Pensata per il tablet in orizzontale.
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
  return <Regia esci={esci} />
}

// Schermata di regia per lo staff: barra delle schede (emoji), mini player sempre visibile e pannello della scheda.
export function Regia({ esci }: { esci: () => void }) {
  const [scheda, setScheda] = useState(schedaDaHash)

  useEffect(() => {
    const cambia = () => setScheda(schedaDaHash())
    window.addEventListener('hashchange', cambia)
    return () => window.removeEventListener('hashchange', cambia)
  }, [])

  const attiva = SCHEDE.find((s) => s.id === scheda) ?? SCHEDE[0]
  return (
    <div className="regia">
      <div className="regia-fissa">
        <header className="regia-testa">
          <span className="titolo-bangers regia-logo">REGIA</span>
          <nav className="regia-schede">
            {SCHEDE.map((s) => (
              <a key={s.id} href={`#${s.id}`} className={s.id === attiva.id ? 'attiva' : ''} title={s.nome} aria-label={s.nome}
                aria-current={s.id === attiva.id ? 'page' : undefined}>{s.emoji}</a>
            ))}
          </nav>
          <span className="regia-scheda-nome">{attiva.nome}</span>
          <button className="secondario regia-esci" onClick={esci} title="Esci" aria-label="Esci">🚪</button>
        </header>
        <MiniPlayer />
      </div>
      <div className="pannelli">
        <attiva.Componente />
      </div>
    </div>
  )
}
