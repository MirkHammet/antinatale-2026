import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'

// "Confsperma la tua presenza anale": risposte, etichette e stato condiviso della propria presenza.

export type Arrivo = 'inizio' | 'prima_cena' | 'dopo_cena'
export type Bevanda = 'sbibbo' | 'yuno_bianco' | 'yuno_rosso'

export type Presenza = {
  profilo_id: string
  partecipa: boolean
  arrivo: Arrivo | null
  bevande: Bevanda[]
  aggiornato_il: string
}

export const RISPOSTE = {
  si: 'Certo mannaggia al bambinello Gesù',
  no: 'Noooooo porcoddio nooooooooooo!',
} as const

export const ARRIVI: { id: Arrivo; etichetta: string; breve: string }[] = [
  { id: 'inizio', etichetta: 'Porco Dio dall’inizio!', breve: 'Dall’inizio' },
  { id: 'prima_cena', etichetta: 'Mannaggia la Madonna prima di cena.', breve: 'Prima di cena' },
  { id: 'dopo_cena', etichetta: 'Dopo cena mannaggia a Crishto.', breve: 'Dopo cena' },
]

export const BEVANDE: { id: Bevanda; etichetta: string }[] = [
  { id: 'sbibbo', etichetta: 'Sbibbo' },
  { id: 'yuno_bianco', etichetta: 'Y u no (bianco smegma)' },
  { id: 'yuno_rosso', etichetta: 'Y u no (rosso cappella)' },
]

// Stato condiviso della propria presenza: il banner, il modulo e il profilo leggono lo stesso dato,
// così dopo il salvataggio il banner sparisce subito senza aspettare il Realtime.
type Stato = { caricata: boolean; presenza: Presenza | null; profiloId: string | null }
let stato: Stato = { caricata: false, presenza: null, profiloId: null }
const ascoltatori = new Set<() => void>()
function imposta(nuovo: Stato) {
  stato = nuovo
  ascoltatori.forEach((a) => a())
}

async function carica(profiloId: string) {
  const { data } = await supabase.from('presenze').select('*').eq('profilo_id', profiloId).maybeSingle()
  if (stato.profiloId === profiloId) imposta({ caricata: true, presenza: (data as Presenza) ?? null, profiloId })
}

export function useMiaPresenza(profiloId: string | undefined) {
  const s = useSyncExternalStore(
    (a) => {
      ascoltatori.add(a)
      return () => ascoltatori.delete(a)
    },
    () => stato,
  )
  useEffect(() => {
    if (!profiloId) return
    if (stato.profiloId !== profiloId) {
      imposta({ caricata: false, presenza: null, profiloId })
      carica(profiloId)
    }
  }, [profiloId])
  return s.profiloId === profiloId ? s : { caricata: false, presenza: null, profiloId: profiloId ?? null }
}

export async function salvaPresenza(profiloId: string, partecipa: boolean, arrivo: Arrivo | null, bevande: Bevanda[]) {
  const valori = partecipa ? { partecipa, arrivo, bevande } : { partecipa, arrivo: null, bevande: [] }
  // insert la prima volta, update dopo: l'upsert proverebbe ad aggiornare anche profilo_id, che non è modificabile.
  const { data, error } = stato.presenza
    ? await supabase.from('presenze').update(valori).eq('profilo_id', profiloId).select().single()
    : await supabase.from('presenze').insert({ profilo_id: profiloId, ...valori }).select().single()
  if (!error && data) imposta({ caricata: true, presenza: data as Presenza, profiloId })
  return error
}

// Bevande nell'ordine del modulo, con il loro nome per esteso.
export function nomiBevande(bevande: Bevanda[]): string {
  return BEVANDE.filter((b) => bevande.includes(b.id)).map((b) => b.etichetta).join(', ')
}

export function descriviPresenza(p: Presenza): string {
  if (!p.partecipa) return 'Non vieni'
  const arrivo = ARRIVI.find((a) => a.id === p.arrivo)?.breve ?? ''
  const bevande = nomiBevande(p.bevande)
  return `Vieni · ${arrivo.toLowerCase()} · ${bevande}`
}
