import { useCallback, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'
import { useFacce } from './quiz'
import { CAMPI_GADGET, type GadgetVinto } from './Gadget'

// Torneo del picchiaduro (eliminazione diretta): tabellone in torneo_incontri (edizione corrente in torneo_stato).
// Le scritture passano solo dalle rpc della regia: torneo_iscrivi, torneo_genera, torneo_vince.

export type StatoTorneo = {
  edizione: number
  turni: number
  gironi: number // 0 = niente qualificazioni, 4 = gironi A-D (turno 1)
  giocatori: number
  generato_il: string | null
  primo: string | null
  secondo: string | null
  terzo: string | null
  concluso: boolean
  gadget_esaurito: boolean
  gadget: GadgetVinto | null
}

export type Incontro = {
  id: number
  turno: number
  posizione: number // 0 = finale per il 3° posto
  giocatore1: string | null
  giocatore2: string | null
  vincitore: string | null
  bye: boolean
  girone: string | null // incontro di qualificazione (turno 1) del girone A-D
}

// Classifica di un girone (rpc torneo_classifica): passano i primi 2 quando il girone è completo.
export type RigaGirone = {
  girone: string
  profilo_id: string
  vittorie: number
  giocate: number
  posizione: number
  pari: boolean // pari con qualcuno: la posizione l'ha decisa il sorteggio
  completo: boolean
}

export type Giocatore = { id: string; nome: string; soprannome: string | null; foto_path: string | null }

export type Torneo = {
  stato: StatoTorneo | null
  incontri: Incontro[]
  giocatori: Map<string, Giocatore>
  classifica: RigaGirone[]
  facce: Record<string, string>
  prossimo: Incontro | null
  ricarica: () => void
}

export function useTorneo(): Torneo {
  const [stato, setStato] = useState<StatoTorneo | null>(null)
  const [incontri, setIncontri] = useState<Incontro[]>([])
  const [giocatori, setGiocatori] = useState<Map<string, Giocatore>>(new Map())
  const [classifica, setClassifica] = useState<RigaGirone[]>([])

  const carica = useCallback(async () => {
    const s = await supabase.from('torneo_stato')
      .select(`edizione, turni, gironi, giocatori, generato_il, primo, secondo, terzo, concluso, gadget_esaurito, gadget:gadget_id (${CAMPI_GADGET})`)
      .eq('id', 1).maybeSingle()
    if (s.error || !s.data) return
    const st = s.data as unknown as StatoTorneo
    const [i, p, c] = await Promise.all([
      supabase.from('torneo_incontri').select('id, turno, posizione, giocatore1, giocatore2, vincitore, bye, girone')
        .eq('edizione', st.edizione).order('turno').order('posizione'),
      supabase.from('profili').select('id, nome, soprannome, foto_path'),
      st.gironi ? supabase.rpc('torneo_classifica', { p_edizione: st.edizione }) : Promise.resolve({ data: [] }),
    ])
    setStato(st)
    setClassifica(((c.data as RigaGirone[] | null) ?? []).sort((a, b) => a.girone.localeCompare(b.girone) || a.posizione - b.posizione))
    setIncontri((i.data as Incontro[] | null) ?? [])
    setGiocatori(new Map(((p.data as Giocatore[] | null) ?? []).map((g) => [g.id, g])))
  }, [])
  useRicaricaSu(['torneo_stato', 'torneo_incontri', 'torneo_gironi'], carica)

  const facce = useFacce([...giocatori.values()].map((g) => g.foto_path))
  return { stato, incontri, giocatori, classifica, facce, prossimo: prossimoIncontro(incontri), ricarica: carica }
}

// Il prossimo da giocare: il primo con tutti e due i giocatori e senza vincitore (turno per turno; la finalina
// per il 3° posto ha posizione 0, quindi viene prima della finale).
export function prossimoIncontro(incontri: Incontro[]): Incontro | null {
  return incontri.find((i) => !i.bye && i.giocatore1 && i.giocatore2 && !i.vincitore) ?? null
}

export function nomeTurno(turno: number, turni: number, posizione = 1): string {
  if (posizione === 0) return 'Finale 3° posto'
  const mancano = turni - turno
  if (mancano === 0) return 'Finale'
  if (mancano === 1) return 'Semifinali'
  if (mancano === 2) return 'Quarti'
  if (mancano === 3) return 'Ottavi'
  return `Turno ${turno}`
}

// Nome del turno di un incontro: "Girone A" per le qualificazioni.
export function nomeIncontro(i: Incontro, turni: number): string {
  return i.girone ? `Girone ${i.girone}` : nomeTurno(i.turno, turni, i.posizione)
}

// Le qualificazioni sono finite (o non ci sono): si guarda il tabellone a eliminazione.
export function qualificazioniFinite(incontri: Incontro[]): boolean {
  return !incontri.some((i) => i.girone && !i.vincitore)
}

export function nomeGiocatore(g: Giocatore | undefined | null): string {
  return g ? g.nome : '?'
}

// Incontri raggruppati per colonna del tabellone (la finalina va nella colonna della finale, sotto).
export function colonne(incontri: Incontro[], turni: number): { turno: number; nome: string; incontri: Incontro[] }[] {
  const out = []
  const primo = incontri.some((i) => i.girone) ? 2 : 1
  for (let t = primo; t <= turni; t++) {
    const lista = incontri.filter((i) => i.turno === t).sort((a, b) => (a.posizione || 99) - (b.posizione || 99))
    out.push({ turno: t, nome: nomeTurno(t, turni), incontri: lista })
  }
  return out
}

// Numero dell'incontro nell'ordine di gioco (senza i bye), per "Incontro 3 di 12".
export function ordineDiGioco(incontri: Incontro[]): Map<number, number> {
  const giocabili = incontri.filter((i) => !i.bye)
  return new Map(giocabili.map((i, n) => [i.id, n + 1]))
}
