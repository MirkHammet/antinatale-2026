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
import { risposteMancanti } from './profiloCompleto'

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

  const mancanti = risposteMancanti(profilo)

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
        {mancanti > 0 && scheda !== 'profilo' && (
          <a className="banner-profilo" href="#profilo">
            <span className="pallino" aria-hidden="true" />
            <span>
              Profilo incompleto: {mancanti === 1 ? 'manca una risposta' : `mancano ${mancanti} risposte`}.
              La regia ti giudicherà.
            </span>
            <strong>Completa</strong>
          </a>
        )}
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
            <span aria-hidden="true" className="icona-scheda">
              {s.icona}
              {s.id === 'profilo' && mancanti > 0 && <span className="pallino" />}
            </span>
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
