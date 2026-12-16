import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { inApp, sistema } from './Installa'

// Fotocamera dentro l'app per la faccia brutta del profilo.
// Usa getUserMedia: il browser chiede il permesso la prima volta e lo scatto è immediato
// (con <input capture> alcuni Android non aprivano la fotocamera, altri ci mettevano secondi).
// Se il permesso è negato o la fotocamera non c'è, spiega come sbloccarla e offre
// la fotocamera del telefono e la galleria come alternative.

type Stato = 'avvio' | 'pronta' | 'negata' | 'assente'
type Scatto = { blob: Blob; url: string }

const LATO = 640 // la faccia si salva quadrata, come la mostrano i cerchi dell'app

export function Fotocamera({ chiudi, usa }: { chiudi: () => void; usa: (foto: Blob) => Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null)
  const flusso = useRef<MediaStream | null>(null)
  const [fronte, setFronte] = useState(true)
  const [tentativo, setTentativo] = useState(0)
  const [stato, setStato] = useState<Stato>('avvio')
  const [piuCamere, setPiuCamere] = useState(false)
  const [scatto, setScatto] = useState<Scatto | null>(null)
  const [invio, setInvio] = useState(false)

  // Blocca lo scorrimento della pagina sotto finché è aperta.
  useEffect(() => {
    const prima = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prima
    }
  }, [])

  // Accende la fotocamera (e la spegne quando si chiude o si gira).
  useEffect(() => {
    let annullato = false
    async function accendi() {
      setStato('avvio')
      if (!navigator.mediaDevices?.getUserMedia) {
        setStato('assente')
        return
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: fronte ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        })
        if (annullato) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        flusso.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => undefined)
        }
        setStato('pronta')
        const dispositivi = await navigator.mediaDevices.enumerateDevices().catch(() => [])
        if (!annullato) setPiuCamere(dispositivi.filter((d) => d.kind === 'videoinput').length > 1)
      } catch (e) {
        if (annullato) return
        const nome = (e as DOMException)?.name
        setStato(nome === 'NotAllowedError' || nome === 'SecurityError' ? 'negata' : 'assente')
      }
    }
    accendi()
    return () => {
      annullato = true
      flusso.current?.getTracks().forEach((t) => t.stop())
      flusso.current = null
    }
  }, [fronte, tentativo])

  useEffect(() => () => {
    if (scatto) URL.revokeObjectURL(scatto.url)
  }, [scatto])

  function scatta() {
    const v = video.current
    if (!v || !v.videoWidth) return
    // ritaglio quadrato al centro, rimpicciolito a LATO; la frontale si salva come la vedi (a specchio)
    const lato = Math.min(v.videoWidth, v.videoHeight)
    const dest = Math.min(LATO, lato)
    const tela = document.createElement('canvas')
    tela.width = dest
    tela.height = dest
    const ctx = tela.getContext('2d')!
    if (fronte) {
      ctx.translate(dest, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(v, (v.videoWidth - lato) / 2, (v.videoHeight - lato) / 2, lato, lato, 0, 0, dest, dest)
    tela.toBlob((b) => b && setScatto({ blob: b, url: URL.createObjectURL(b) }), 'image/jpeg', 0.88)
  }

  async function salva(foto: Blob) {
    setInvio(true)
    await usa(foto)
    setInvio(false)
    chiudi()
  }

  function daFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) salva(file)
  }

  const alternative = (
    <div className="fotocamera-alternative">
      <label className="secondario tasto-etichetta">
        Usa la fotocamera del telefono
        <input type="file" accept="image/*" capture="user" onChange={daFile} hidden />
      </label>
      <label className="secondario tasto-etichetta">
        Scegli una foto dalla galleria
        <input type="file" accept="image/*" onChange={daFile} hidden />
      </label>
    </div>
  )

  return createPortal(
    <div className="fotocamera" role="dialog" aria-label="Scatta la tua faccia più brutta">
      <div className="fotocamera-vista">
        <video ref={video} className={fronte ? 'specchio' : ''} playsInline muted autoPlay
          style={{ visibility: stato === 'pronta' && !scatto ? 'visible' : 'hidden' }} />
        {scatto && <img src={scatto.url} alt="La tua faccia appena scattata" className="anteprima-faccia" />}
        {stato === 'pronta' && !scatto && <div className="fotocamera-guida" aria-hidden="true" />}
        {stato === 'avvio' && <p className="fotocamera-avviso marker">Accendo la fotocamera...<br />Se il telefono chiede il permesso, consenti.</p>}
        {stato === 'negata' && (
          <div className="fotocamera-avviso">
            <p className="marker">Il telefono non dà la fotocamera all'app.</p>
            <Sblocca />
            <button type="button" className="primario" onClick={() => setTentativo((t) => t + 1)}>Riprova</button>
            {alternative}
          </div>
        )}
        {stato === 'assente' && (
          <div className="fotocamera-avviso">
            <p className="marker">Da qui la fotocamera non parte.</p>
            <p>Se hai aperto il link dentro un'altra app (WhatsApp, Telegram, Facebook...), aprilo in Chrome o Safari. Intanto puoi usare una di queste:</p>
            {alternative}
          </div>
        )}
        {invio && <p className="fotocamera-avviso marker">Salvo la faccia...</p>}
      </div>

      <div className="fotocamera-comandi">
        <button type="button" className="secondario" onClick={chiudi} disabled={invio}>Annulla</button>
        {scatto ? (
          <>
            <button type="button" className="primario" onClick={() => salva(scatto.blob)} disabled={invio}>Tienila</button>
            <button type="button" className="secondario" onClick={() => setScatto(null)} disabled={invio}>Rifalla</button>
          </>
        ) : stato !== 'pronta' ? (
          <>
            <span />
            <span />
          </>
        ) : (
          <>
            <button type="button" className="tasto-scatto" onClick={scatta} aria-label="Scatta" />
            {piuCamere
              ? <button type="button" className="secondario" onClick={() => setFronte((f) => !f)}>Gira</button>
              : <span />}
          </>
        )}
      </div>
      {stato === 'pronta' && !scatto && (
        <label className="fotocamera-galleria">
          oppure scegli dalla galleria
          <input type="file" accept="image/*" onChange={daFile} hidden />
        </label>
      )}
    </div>,
    document.body,
  )
}

// Come ridare il permesso della fotocamera, a seconda del telefono.
function Sblocca() {
  const s = sistema()
  if (s === 'ios') {
    return (
      <ol className="passi-installa">
        <li>Apri <strong>Impostazioni</strong> e scegli <strong>Safari</strong> (o l'app da cui hai aperto il link).</li>
        <li>In <strong>Fotocamera</strong> scegli <strong>Consenti</strong> o <strong>Chiedi</strong>.</li>
        <li>Torna qui e tocca <strong>Riprova</strong>.</li>
      </ol>
    )
  }
  if (s === 'android' && inApp()) {
    return (
      <ol className="passi-installa">
        <li>Tieni premuta l'icona dell'app Antinatale e tocca <strong>Informazioni app</strong> (la "i").</li>
        <li>In <strong>Autorizzazioni</strong> o <strong>Impostazioni sito</strong> metti <strong>Fotocamera: Consenti</strong>.</li>
        <li>Se non basta: Impostazioni del telefono, App, <strong>Chrome</strong>, Autorizzazioni, Fotocamera, Consenti.</li>
        <li>Torna qui e tocca <strong>Riprova</strong>.</li>
      </ol>
    )
  }
  return (
    <ol className="passi-installa">
      <li>Tocca l'icona accanto all'indirizzo in alto (il lucchetto o le due lineette).</li>
      <li>Apri <strong>Autorizzazioni</strong> e metti <strong>Fotocamera: Consenti</strong>.</li>
      <li>Se non c'è: Impostazioni del telefono, App, <strong>Chrome</strong>, Autorizzazioni, Fotocamera, Consenti.</li>
      <li>Torna qui e tocca <strong>Riprova</strong>.</li>
    </ol>
  )
}
