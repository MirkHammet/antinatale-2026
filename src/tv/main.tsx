import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../comune/tema.css'
import { ProviderSessione, SchermoAccesso, useSessione } from '../comune/sessione'

// Segnaposto del player/TV: lo sviluppa il sotto task "regia, player e TV".
// Girerà sul Mac da un server locale che serve anche MP3 e video.
function Tv() {
  const { sessione, profilo } = useSessione()
  if (!sessione) return <SchermoAccesso sottotitolo="Player e TV" />
  if (profilo?.ruolo !== 'staff') return <div className="schermo-centrale"><p className="marker">STAFF ONLY</p></div>
  return <div className="schermo-centrale"><h1 className="titolo-bangers">ANTINATALE 2026</h1></div>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProviderSessione>
      <Tv />
    </ProviderSessione>
  </StrictMode>,
)
