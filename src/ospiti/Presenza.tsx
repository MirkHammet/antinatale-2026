import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSessione } from '../comune/sessione'
import { ARRIVI, BEVANDE, RISPOSTE, salvaPresenza, useMiaPresenza, type Arrivo, type Bevanda } from '../comune/presenze'

// Banner in cima a ogni scheda finché l'ospite non ha confspermato la sua presenza.
export function BannerPresenza() {
  const { profilo } = useSessione()
  const { caricata, presenza } = useMiaPresenza(profilo?.id)
  const [aperto, setAperto] = useState(false)
  if (!caricata || presenza) return null
  return (
    <>
      <button className="banner-presenza" onClick={() => setAperto(true)}>
        <span className="banner-titolo">Confsperma la tua presenza anale</span>
        <span className="banner-testo">Confsperma subito, sarà preso sold-out! Dicce quando arivi e che cazzo te bevi cosi mannamo Sirvano a fa la spesa.</span>
        <span className="banner-azione">Rispondi ora porcodio</span>
      </button>
      {aperto && <ModuloPresenza chiudi={() => setAperto(false)} />}
    </>
  )
}

// Modulo a tutto schermo: si usa dal banner e dal profilo per cambiare idea.
export function ModuloPresenza({ chiudi }: { chiudi: () => void }) {
  const { profilo } = useSessione()
  const { presenza } = useMiaPresenza(profilo?.id)
  const [partecipa, setPartecipa] = useState<boolean | null>(presenza?.partecipa ?? null)
  const [arrivo, setArrivo] = useState<Arrivo | null>(presenza?.arrivo ?? null)
  const [bevande, setBevande] = useState<Bevanda[]>(presenza?.bevande ?? [])
  const [errore, setErrore] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)

  // Blocca lo scorrimento della pagina sotto al modulo finché è aperto.
  useEffect(() => {
    const prima = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prima
    }
  }, [])

  const completo = partecipa === false || (partecipa === true && !!arrivo && bevande.length > 0)

  function scambia(b: Bevanda) {
    setBevande((prima) => (prima.includes(b) ? prima.filter((x) => x !== b) : [...prima, b]))
  }

  async function conferma() {
    if (!profilo || partecipa === null || !completo) return
    setAttesa(true)
    const errore = await salvaPresenza(profilo.id, partecipa, arrivo, bevande)
    setAttesa(false)
    if (errore) setErrore('Non salvato, riprova')
    else chiudi()
  }

  // Portale su <body>: il contenuto delle schede crea un suo livello e la barra in basso finirebbe sopra al modulo.
  return createPortal(
    <div className="foglio-presenza" role="dialog" aria-modal="true" aria-labelledby="titolo-presenza">
      <div className="foglio-contenuto">
        <button className="chiudi-foglio" onClick={chiudi} aria-label="Chiudi">✕</button>
        <h2 id="titolo-presenza" className="titolo-bangers">Confsperma la tua presenza anale</h2>

        <h3 className="domanda-presenza">Vieni all’Antinatale?</h3>
        <div className="scelte-presenza">
          <button className={`scelta ${partecipa === true ? 'scelta-si' : ''}`} aria-pressed={partecipa === true} onClick={() => setPartecipa(true)}>
            {RISPOSTE.si}
          </button>
          <button className={`scelta ${partecipa === false ? 'scelta-no' : ''}`} aria-pressed={partecipa === false} onClick={() => setPartecipa(false)}>
            {RISPOSTE.no}
          </button>
        </div>

        {partecipa && (
          <>
            <h3 className="domanda-presenza">A che ora arrivi?</h3>
            <div className="scelte-presenza">
              {ARRIVI.map((a) => (
                <button key={a.id} className={`scelta ${arrivo === a.id ? 'scelta-si' : ''}`} aria-pressed={arrivo === a.id} onClick={() => setArrivo(a.id)}>
                  {a.etichetta}
                </button>
              ))}
            </div>

            <h3 className="domanda-presenza">Cosa bevi, oltre a sperma e piscio di vacca?</h3>
            <p className="nota">Puoi sceglierne più di uno.</p>
            <div className="scelte-presenza">
              {BEVANDE.map((b) => (
                <button key={b.id} className={`scelta ${bevande.includes(b.id) ? 'scelta-si' : ''}`} aria-pressed={bevande.includes(b.id)} onClick={() => scambia(b.id)}>
                  {bevande.includes(b.id) ? '✓ ' : ''}{b.etichetta}
                </button>
              ))}
            </div>
          </>
        )}

        {errore && <p className="errore">{errore}</p>}
        <button className="primario conferma-presenza" disabled={!completo || attesa} onClick={conferma}>
          {attesa ? 'Salvo...' : partecipa === false ? 'Confermo, non vengo' : 'Confsperma'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
