import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'

// Biglietto nominativo: emesso dal database quando un ospite conferma la presenza.
// Nome, soprannome e foto vengono dal profilo, arrivo e bevande dalla presenza: il biglietto non li copia.

export type Biglietto = {
  profilo_id: string
  numero: number
  codice: string
  fila: string
  posto: string
  emesso_il: string
  entrato_il: string | null
}

export const SETTORE = 'GOLDEN RAIN CIRCLE'
export const INGRESSO = 'OFFERTO DA RE ARCÙ'
export const BATTUTA = 'Vietato l’ingresso senza preservativo.'
export const DATA_BREVE = 'SAB 19/12'
export const DATA_LUNGA = 'SAB 19 DIC 2026'
export const APERTURA = '15:30'
export const LUOGO = 'LA TANA'

const due = (n: number) => String(n).padStart(2, '0')
export const numeroBiglietto = (n: number) => due(n)
// Stesso formato dei biglietti 2025: 666 + data + progressivo.
export const codiceStampato = (n: number) => `666-20261219-${due(n)}`

// Il QR porta alla regia: scansionato con la fotocamera del telefono apre direttamente la validazione.
export function urlIngresso(codice: string): string {
  return new URL(`${import.meta.env.BASE_URL}regia.html#ingresso=${codice}`, window.location.origin).toString()
}

// Accetta sia l'URL del QR sia il codice nudo (scritto a mano).
export function codiceDaQr(testo: string): string | null {
  const t = testo.trim()
  const m = t.match(/ingresso=([0-9a-f]{32})/i) ?? t.match(/^([0-9a-f]{32})$/i)
  return m ? m[1].toLowerCase() : null
}

export function useQr(codice: string | undefined): string | null {
  const [svg, setSvg] = useState<string | null>(null)
  useEffect(() => {
    if (!codice) return
    QRCode.toString(urlIngresso(codice), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg)
  }, [codice])
  return svg
}

// Il proprio biglietto e quanti ne sono stati emessi, aggiornati in diretta.
export function useMioBiglietto(profiloId: string | undefined) {
  const [stato, setStato] = useState<{ caricato: boolean; biglietto: Biglietto | null; totale: number | null }>({
    caricato: false,
    biglietto: null,
    totale: null,
  })
  const carica = useCallback(async () => {
    if (!profiloId) return
    const [b, t] = await Promise.all([
      supabase.from('biglietti').select('*').eq('profilo_id', profiloId).maybeSingle(),
      supabase.rpc('biglietti_totale'),
    ])
    setStato({ caricato: true, biglietto: (b.data as Biglietto) ?? null, totale: (t.data as number) ?? null })
  }, [profiloId])
  useRicaricaSu(['biglietti'], carica, [carica])
  return stato
}
