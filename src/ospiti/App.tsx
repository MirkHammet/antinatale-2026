import { useEffect, useState } from 'react'
import { Neve, SchermoAccesso, useSessione } from '../comune/sessione'
import { urlGrafica } from '../comune/grafica'
import Live from './pagine/Live'
import Voto from './pagine/Voto'
import Classifica from './pagine/Classifica'
import Giochi from './pagine/Giochi'
import Profilo from './pagine/Profilo'
import { BannerPresenza } from './Presenza'
import { StrisciaInstalla } from './Installa'

// Navigazione a schede con l'hash (#voto, #classifica...): niente router, niente dipendenze.
const SCHEDE = [
  { id: 'live', etichetta: 'Live', icona: '🎤' },
  { id: 'voto', etichetta: 'Voto', icona: '🗳️' },
  { id: 'classifica', etichetta: 'Classifica', icona: '🏆' },
  { id: 'giochi', etichetta: 'Giochi', icona: '🎲' },
  { id: 'profilo', etichetta: 'Profilo', icona: '😈' },
] as const
type IdScheda = (typeof SCHEDE)[number]['id']

function schedaDaHash(): IdScheda {
  const h = window.location.hash.replace('#', '')
  return (SCHEDE.find((s) => s.id === h)?.id ?? 'voto') as IdScheda
}

export default function App() {
  const { sessione, profilo } = useSessione()
  const [scheda, setScheda] = useState<IdScheda>(schedaDaHash)

  useEffect(() => {
    const cambia = () => setScheda(schedaDaHash())
    window.addEventListener('hashchange', cambia)
    return () => window.removeEventListener('hashchange', cambia)
  }, [])

  if (!sessione) return <SchermoAccesso />
  if (!profilo) {
    return (
      <div className="schermo-centrale">
        <p className="marker">Carico il tuo profilo...</p>
      </div>
    )
  }

  return (
    <div className="app-ospiti">
      <Neve />
      <Intestazione />
      <main className="contenuto">
        <BannerPresenza />
        <StrisciaInstalla />
        {scheda === 'live' && <Live />}
        {scheda === 'voto' && <Voto />}
        {scheda === 'classifica' && <Classifica />}
        {scheda === 'giochi' && <Giochi />}
        {scheda === 'profilo' && <Profilo />}
      </main>
      <nav className="schede">
        {SCHEDE.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={s.id === scheda ? 'attiva' : ''}>
            <span aria-hidden="true">{s.icona}</span>
            {s.etichetta}
          </a>
        ))}
      </nav>
    </div>
  )
}

function Intestazione() {
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => {
    urlGrafica('logo.png').then(setLogo)
  }, [])
  return (
    <header className="intestazione">
      {logo && <img src={logo} alt="" className="logo" />}
      <div className="titolo-bangers piccolo">ANTINATALE 2026</div>
    </header>
  )
}
