import { useCallback, useEffect, useRef, useState } from 'react'
import QrScanner from 'qr-scanner'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import { urlFacce } from '../../comune/grafica'
import { codiceDaQr, codiceStampato, numeroBiglietto, type Biglietto } from '../../comune/biglietti'
import StampaBiglietti from './StampaBiglietti'
import './biglietti.css'

// Su alcuni Android (il tablet della regia) il BarcodeDetector nativo apre la fotocamera ma non riconosce mai nulla,
// per esempio finché Play Services non ha scaricato il modulo dei codici. Usiamo sempre il lettore JavaScript di qr-scanner.
;(QrScanner as unknown as { _disableBarcodeDetector: boolean })._disableBarcodeDetector = true

// Zona letta: tutto il fotogramma (non solo il quadrato centrale), ridotto al massimo a 800 px di lato.
function zonaIntera(v: HTMLVideoElement) {
  const scala = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight))
  return { x: 0, y: 0, width: v.videoWidth, height: v.videoHeight, downScaledWidth: Math.round(v.videoWidth * scala), downScaledHeight: Math.round(v.videoHeight * scala) }
}

type Persona = { id: string; nome: string; soprannome: string | null; foto_path: string | null }
type Esito =
  | { tipo: 'valido' | 'gia_entrato'; biglietto: Biglietto; persona: Persona | null; foto: string | null }
  | { tipo: 'sconosciuto'; testo: string }

const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

function codiceDalLink(): string | null {
  const m = window.location.hash.match(/^#ingresso=([0-9a-f]+)/i)
  return m ? m[1].toLowerCase() : null
}

// Ingresso: scansione del QR dei biglietti, lista di chi è entrato, stampa dei biglietti fisici.
export default function PannelloIngresso() {
  const [biglietti, setBiglietti] = useState<Biglietto[]>([])
  const [persone, setPersone] = useState<Map<string, Persona>>(new Map())
  const [esito, setEsito] = useState<Esito | null>(null)
  const [scansiono, setScansiono] = useState(false)
  const [manuale, setManuale] = useState('')
  const [stampa, setStampa] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const ultimo = useRef<{ codice: string; quando: number } | null>(null)

  const carica = useCallback(async () => {
    const [b, p] = await Promise.all([
      supabase.from('biglietti').select('*').order('numero'),
      supabase.from('profili').select('id, nome, soprannome, foto_path'),
    ])
    setBiglietti((b.data as Biglietto[]) ?? [])
    setPersone(new Map(((p.data as Persona[]) ?? []).map((x) => [x.id, x])))
  }, [])
  useRicaricaSu(['biglietti', 'profili'], carica)

  const valida = useCallback(async (codice: string) => {
    // la fotocamera legge lo stesso QR più volte al secondo: un codice conta una volta ogni 4 secondi
    const adesso = Date.now()
    if (ultimo.current && ultimo.current.codice === codice && adesso - ultimo.current.quando < 4000) return
    ultimo.current = { codice, quando: adesso }

    const { data } = await supabase.from('biglietti').select('*').eq('codice', codice).maybeSingle()
    if (!data) {
      setEsito({ tipo: 'sconosciuto', testo: 'Biglietto sconosciuto: falso o annullato.' })
      navigator.vibrate?.([80, 60, 80])
      return
    }
    let biglietto = data as Biglietto
    let tipo: 'valido' | 'gia_entrato' = 'gia_entrato'
    if (!biglietto.entrato_il) {
      // solo se nessuno l'ha già segnato nel frattempo
      const r = await supabase.from('biglietti').update({ entrato_il: new Date().toISOString() })
        .eq('codice', codice).is('entrato_il', null).select().maybeSingle()
      if (r.data) {
        biglietto = r.data as Biglietto
        tipo = 'valido'
      }
    }
    const { data: p } = await supabase.from('profili').select('id, nome, soprannome, foto_path').eq('id', biglietto.profilo_id).maybeSingle()
    const persona = (p as Persona) ?? null
    const foto = persona?.foto_path ? (await urlFacce([persona.foto_path]))[persona.foto_path] ?? null : null
    setEsito({ tipo, biglietto, persona, foto })
    carica()
    navigator.vibrate?.(tipo === 'valido' ? 120 : [80, 60, 80])
  }, [carica])

  // QR letto con la fotocamera del telefono: il link apre la regia direttamente su questo pannello.
  useEffect(() => {
    const codice = codiceDalLink()
    if (codice) {
      window.history.replaceState(null, '', '#ingresso')
      valida(codice)
    }
  }, [valida])

  useEffect(() => {
    if (!scansiono || !video.current) return
    const lettore = new QrScanner(
      video.current,
      (r) => {
        const codice = codiceDaQr(r.data)
        if (codice) valida(codice)
        else setEsito({ tipo: 'sconosciuto', testo: 'Questo QR non è un biglietto dell’Antinatale.' })
      },
      { preferredCamera: 'environment', maxScansPerSecond: 6, calculateScanRegion: zonaIntera },
    )
    lettore.start().then(() => {
      // messa a fuoco continua dove il browser la permette: con il fuoco fisso un QR da vicino resta sfocato
      const traccia = (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]
      traccia?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
    }).catch((e) => {
      const motivo = e instanceof Error ? e.message : String(e)
      setEsito({ tipo: 'sconosciuto', testo: `Fotocamera non disponibile (${motivo}): dai il permesso, usa “Foto del QR” o scrivi il codice.` })
      setScansiono(false)
    })
    return () => {
      lettore.stop()
      lettore.destroy()
    }
  }, [scansiono, valida])

  // Piano B: foto del QR con la fotocamera di sistema, letta da qr-scanner.
  async function leggiFoto(file: File | undefined) {
    if (!file) return
    try {
      const r = await QrScanner.scanImage(file, { returnDetailedScanResult: true })
      const codice = codiceDaQr(r.data)
      if (codice) valida(codice)
      else setEsito({ tipo: 'sconosciuto', testo: 'Questo QR non è un biglietto dell’Antinatale.' })
    } catch {
      setEsito({ tipo: 'sconosciuto', testo: 'Nella foto non trovo un QR: riprova più da vicino e con più luce.' })
    }
  }

  async function segna(b: Biglietto, entrato: boolean) {
    await supabase.from('biglietti').update({ entrato_il: entrato ? new Date().toISOString() : null }).eq('codice', b.codice)
    carica()
  }

  const entrati = biglietti.filter((b) => b.entrato_il).length

  return (
    <section className="pannello pannello-largo ingresso">
      <div className="ingresso-testa">
        <h2 className="sezione">Ingresso</h2>
        <strong className="ingresso-conta">{entrati} / {biglietti.length} dentro</strong>
        <button className="secondario" onClick={() => setStampa(true)} disabled={!biglietti.length}>🖨️ Stampa biglietti</button>
      </div>

      <div className="ingresso-comandi">
        <button className={scansiono ? 'pericolo' : 'primario'} onClick={() => setScansiono(!scansiono)}>
          {scansiono ? 'Ferma la fotocamera' : '📷 Scansiona un biglietto'}
        </button>
        <label className="secondario bottone-file">
          📸 Foto del QR
          <input type="file" accept="image/*" capture="environment" onChange={(e) => { leggiFoto(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </div>
      {scansiono && <div className="ingresso-camera"><video ref={video} className="ingresso-video" muted playsInline autoPlay /></div>}

      {esito && (
        <div className={`ingresso-esito ${esito.tipo}`} role="status">
          {esito.tipo === 'sconosciuto' ? (
            <strong className="esito-titolo">✕ {esito.testo}</strong>
          ) : (
            <>
              <div className="esito-faccia">{esito.foto ? <img src={esito.foto} alt="" /> : '🤡'}</div>
              <div>
                <strong className="esito-titolo">
                  {esito.tipo === 'valido' ? '✓ VALIDO, ENTRA PURE' : `⚠ GIÀ ENTRATO ALLE ${ora(esito.biglietto.entrato_il!)}`}
                </strong>
                <div className="esito-nome">{esito.persona?.nome ?? '?'}{esito.persona?.soprannome ? ` “${esito.persona.soprannome}”` : ''}</div>
                <small>N. {numeroBiglietto(esito.biglietto.numero)} · {codiceStampato(esito.biglietto.numero)} · fila {esito.biglietto.fila} · {esito.biglietto.posto}</small>
              </div>
            </>
          )}
          <button className="secondario" onClick={() => setEsito(null)} aria-label="Chiudi">✕</button>
        </div>
      )}

      <form className="riga" onSubmit={(e) => {
        e.preventDefault()
        const codice = codiceDaQr(manuale)
        if (codice) valida(codice)
        else setEsito({ tipo: 'sconosciuto', testo: 'Codice non valido (32 caratteri).' })
        setManuale('')
      }}>
        <input value={manuale} onChange={(e) => setManuale(e.target.value)} placeholder="Codice del QR, se la fotocamera fa i capricci" />
        <button className="secondario">Valida</button>
      </form>

      <table className="tabella-ingresso">
        <thead><tr><th>N.</th><th>Chi</th><th>Posto</th><th>Entrato</th><th /></tr></thead>
        <tbody>
          {biglietti.map((b) => {
            const p = persone.get(b.profilo_id)
            return (
              <tr key={b.profilo_id} className={b.entrato_il ? 'dentro' : ''}>
                <td>{numeroBiglietto(b.numero)}</td>
                <td>{p?.nome ?? '?'}{p?.soprannome ? <small> “{p.soprannome}”</small> : null}</td>
                <td>fila {b.fila} · {b.posto}</td>
                <td>{b.entrato_il ? ora(b.entrato_il) : '—'}</td>
                <td>
                  <button className="secondario" onClick={() => segna(b, !b.entrato_il)}>
                    {b.entrato_il ? 'Annulla' : 'Fai entrare'}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="nota">Il biglietto si emette quando un ospite conferma la presenza; chi poi dice che non viene lo perde e i numeri dopo scalano.</p>

      {stampa && <StampaBiglietti biglietti={biglietti} persone={persone} chiudi={() => setStampa(false)} />}
    </section>
  )
}
