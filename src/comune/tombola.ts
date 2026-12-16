import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'

// Dati della Tombola Antinatale condivisi da telefono, regia e TV.

export type TipoPremio = 'ambo' | 'terno' | 'quaterna' | 'cinquina' | 'tombola'
export const TIPI_PREMIO: TipoPremio[] = ['ambo', 'terno', 'quaterna', 'cinquina', 'tombola']
// Nomi mostrati: il gioco si chiama Trombola, e anche il premio a cartella piena.
export const NOME_PREMIO: Record<TipoPremio, string> = {
  ambo: 'ambo', terno: 'terno', quaterna: 'quaterna', cinquina: 'cinquina', tombola: 'trombola',
}
export type StatoTombola = {
  partita: number
  stato: 'ferma' | 'in_corso' | 'finita'
  aggiornato_il: string
  // false: gli ospiti non vedono (e non ricevono) la cartella finché la regia non la consegna
  cartelle_consegnate: boolean
}
export type Valore = { tipo: TipoPremio; soglia: number; punti: number }
export type Premio = {
  tipo: TipoPremio
  profilo_id: string
  punti: number
  creato_il: string
  profili: { nome: string; soprannome: string | null } | null
  tombola_voci: { testo: string } | null
}
export type Segnata = {
  profilo_id: string
  posizione: number
  segnata_il: string
  profili: { nome: string; soprannome: string | null } | null
  tombola_voci: { testo: string; categoria: string } | null
}
export type Casella = {
  posizione: number
  voce_id: number
  testo: string
  dettaglio: string | null
  categoria: 'canto' | 'bestemmia' | 'evento' | 'frase'
  segnata_il: string | null
}

export const ICONE_CATEGORIA: Record<string, string> = { canto: '🎤', bestemmia: '🔥', evento: '💨', frase: '💬' }

export function nomeDi(p: { nome: string; soprannome: string | null } | null | undefined): string {
  if (!p) return '???'
  return p.soprannome ? `${p.nome} "${p.soprannome}"` : p.nome
}

export function ora(iso: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
}

// Stato, valori, premi e registro della partita corrente, sempre aggiornati in Realtime.
export function useTombola(limiteRegistro = 40) {
  const [stato, setStato] = useState<StatoTombola | null>(null)
  const [valori, setValori] = useState<Valore[]>([])
  const [premi, setPremi] = useState<Premio[]>([])
  const [registro, setRegistro] = useState<Segnata[]>([])
  const [caricato, setCaricato] = useState(false)

  const carica = useCallback(async () => {
    const [s, v] = await Promise.all([
      supabase.from('tombola_stato').select('partita, stato, aggiornato_il, cartelle_consegnate').eq('id', 1).single(),
      supabase.from('tombola_valori').select('tipo, soglia, punti').order('soglia'),
    ])
    const st = s.data as StatoTombola | null
    setStato(st)
    setValori((v.data as Valore[]) ?? [])
    if (!st) return
    const [p, r] = await Promise.all([
      supabase
        .from('tombola_premi')
        .select('tipo, profilo_id, punti, creato_il, profili (nome, soprannome), tombola_voci (testo)')
        .eq('partita', st.partita)
        .order('creato_il'),
      supabase
        .from('tombola_caselle')
        .select('profilo_id, posizione, segnata_il, profili (nome, soprannome), tombola_voci (testo, categoria)')
        .eq('partita', st.partita)
        .not('segnata_il', 'is', null)
        .order('segnata_il', { ascending: false })
        .limit(limiteRegistro),
    ])
    setPremi((p.data as unknown as Premio[]) ?? [])
    setRegistro((r.data as unknown as Segnata[]) ?? [])
    setCaricato(true)
  }, [limiteRegistro])

  // tombola_valori non è in Realtime (cambia di rado): si rilegge insieme al resto a ogni evento.
  useRicaricaSu(['tombola_stato', 'tombola_premi', 'tombola_caselle'], carica)
  return { stato, valori, premi, registro, caricato, ricarica: carica }
}

// Chiama `annuncia` per ogni premio vinto dopo il primo caricamento (per toast e annunci in TV).
export function useNuoviPremi(premi: Premio[], caricato: boolean, annuncia: (p: Premio) => void) {
  const visti = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!caricato) return
    const chiavi = premi.map((p) => `${p.tipo}-${p.creato_il}`)
    if (visti.current === null) {
      visti.current = new Set(chiavi)
      return
    }
    premi.forEach((p, i) => {
      if (!visti.current!.has(chiavi[i])) {
        visti.current!.add(chiavi[i])
        annuncia(p)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premi, caricato])
}

export const TESTO_STATO: Record<StatoTombola['stato'], string> = {
  ferma: 'Ferma: si aspetta la regia',
  in_corso: 'In corso: segna quello che succede!',
  finita: 'Finita: trombola fatta!',
}
