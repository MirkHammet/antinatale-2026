import { useEffect, useState } from 'react'
import { useComando } from '../player/usaPlayer'
import { useDitaStato } from './usaDita'

// Pop-up "Recap delle Dita?" quando il player arriva a un intervallo Dita con "Chiedi il recap" acceso.
// Conto alla rovescia di 10 s: senza risposta il player parte senza recap.
export default function DomandaRecap() {
  const dita = useDitaStato()
  const { invia, errore } = useComando()
  const [ora, setOra] = useState(Date.now())
  const [risposto, setRisposto] = useState<number | null>(null)
  const scade = dita?.domanda_scade_il ? new Date(dita.domanda_scade_il).getTime() : 0
  const id = dita?.domanda_scaletta_id ?? null
  const attiva = id != null && scade > ora - 1000 && risposto !== id

  useEffect(() => {
    if (id == null) return
    const t = window.setInterval(() => setOra(Date.now()), 250)
    return () => clearInterval(t)
  }, [id])

  if (!attiva || !dita) return errore ? <p className="errore mini-errore">{errore}</p> : null
  const secondi = Math.max(0, Math.ceil((scade - ora) / 1000))
  const rispondi = (recap: boolean) => {
    setRisposto(id)
    invia('dita', { recap, avanza: true, scaletta_id: id })
  }
  return (
    <div className="domanda-recap" role="dialog" aria-label="Recap delle Dita">
      <p className="titolo-bangers">🖕 Recap delle Dita?</p>
      <p className="nota">Arriva il Dito {dita.prossimo}. Sì: dal Dito 1 al {dita.prossimo} di fila. Senza risposta parte solo il Dito {dita.prossimo} tra {secondi} s.</p>
      <div className="riga">
        <button className="primario grande" onClick={() => rispondi(true)}>Sì, recap</button>
        <button className="secondario grande" onClick={() => rispondi(false)}>No, solo il {dita.prossimo}</button>
      </div>
    </div>
  )
}
