import { supabase } from './supabase'

// Contratto tra regia (tablet/telefono) e player (Mac collegato alla TV).
// I comandi passano dalla tabella comandi_regia; lo stato istantaneo del player (posizione, volume)
// viaggia sul canale Realtime "player" in broadcast, senza scrivere nel database ogni secondo.
// Solo regia e TV importano questo file: l'app ospiti no.

export type Comando =
  | { comando: 'play'; argomenti: { brano_id?: string; versione_id?: number; scaletta_id?: number; con_intro?: boolean } }
  | { comando: 'play_pausa' | 'pausa' | 'riprendi' | 'stop' | 'prossimo' | 'precedente' | 'ricarica' | 'rileggi_proiezioni'; argomenti?: Record<string, never> }
  | { comando: 'volume'; argomenti: { valore?: number; delta?: number } }
  | { comando: 'cerca'; argomenti: { posizione_s?: number; delta_s?: number } }
  | { comando: 'proiezione'; argomenti: { proiezione_id: string } }
  | { comando: 'estratto'; argomenti: { versione_id: number; percorso: string; inizio_s: number; durata_s: number; round_id?: number } }
  | { comando: 'auto'; argomenti: { attivo: boolean } }
  | { comando: 'pausa_brani'; argomenti: { secondi: number } }
  | { comando: 'vista'; argomenti: { vista: VistaTv } }
  /**
   * Dita dei San Culamo. avanza=true: suona il prossimo Dito (con recap: dal primo fino a lui) e fa avanzare i successivi;
   * avanza=false: solo recap fino all'ultimo suonato. scaletta_id: risposta alla domanda "Recap delle Dita?" di quell'intervallo.
   */
  | { comando: 'dita'; argomenti: { recap: boolean; avanza: boolean; scaletta_id?: number } }
  /** Cambia scaletta (principale o intervallo): a fine brano, o subito se subito=true. */
  | { comando: 'scaletta_attiva'; argomenti: { lista: 'principale' | 'intervallo'; subito?: boolean } }

export type NomeComando = Comando['comando']

/** Cosa mostra la TV quando non c'è un gioco attivo né una proiezione. */
export type VistaTv = 'auto' | 'testo' | 'classifica' | 'logo'

export type StatoPlayer = {
  /** 'brano' | 'proiezione' | 'estratto' | null */
  media: 'brano' | 'proiezione' | 'estratto' | null
  titolo: string | null
  sottotitolo: string | null
  in_riproduzione: boolean
  posizione_s: number
  durata_s: number
  volume: number
  auto: boolean
  /** Secondi di pausa (classifica sulla TV) tra un brano e l'altro con l'automatico acceso. */
  pausa_brani_s?: number
  vista: VistaTv
  prossimo: string | null
  /** Dita in corso: Dito in riproduzione e fin dove arriva (testi cumulativi). */
  dita?: { numero: number; fino: number } | null
  /** Secondi al prossimo brano quando è partito il conto alla rovescia tra un brano e l'altro. */
  pausa_tra_brani_s: number | null
  errore: string | null
  inviato_il: number
}

export const CANALE_PLAYER = 'player-antinatale'
export const EVENTO_STATO = 'stato'

export async function inviaComando<C extends Comando>(comando: C['comando'], argomenti?: C['argomenti']): Promise<string | null> {
  const { error } = await supabase.from('comandi_regia').insert({ comando, argomenti: argomenti ?? {} })
  return error ? error.message : null
}

export function formattaTempo(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${m}:${r.toString().padStart(2, '0')}`
}
