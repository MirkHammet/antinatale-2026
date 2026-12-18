import { useCallback, useState } from 'react'
import { supabase } from './supabase'
import { urlFacce } from './grafica'
import { useRicaricaSu } from './usaDati'

// Classifica generale dei giochi ("Analità"), dalla vista classifica_generale.
// quiz è il punteggio del Squizz normalizzato per posizione (scala fissa, vedi private.punti_scala);
// quiz_grezzo sono i punti per risposta, quiz_posizione la posizione nel Squizz (null finché non si gioca).
export type RigaAnalita = {
  profilo_id: string
  nome: string
  soprannome: string | null
  foto_path: string | null
  totale: number
  tombola: number
  quiz: number
  quiz_grezzo: number
  quiz_posizione: number | null
  ruota: number
  torneo: number
  altro: number
  partecipa: boolean
}

const COLONNE = 'profilo_id, nome, soprannome, foto_path, totale, tombola, quiz, quiz_grezzo, quiz_posizione, ruota, torneo, altro, partecipa'

// Chi non partecipa alla serata compare solo se ha qualche punto (es. punti a mano).
function conta(r: RigaAnalita): boolean {
  return r.partecipa || r.tombola !== 0 || r.quiz_grezzo !== 0 || r.ruota !== 0 || r.torneo !== 0 || r.altro !== 0
}

// Si ricarica quando cambiano i punti (tutti i giochi li scrivono lì, anche il Squizz a fine round e quando
// un round viene annullato), i profili o le presenze (chi partecipa entra nel ranking del Squizz).
export function useAnalita(): { righe: RigaAnalita[] | null; facce: Record<string, string> } {
  const [righe, setRighe] = useState<RigaAnalita[] | null>(null)
  const [facce, setFacce] = useState<Record<string, string>>({})
  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('classifica_generale')
      .select(COLONNE)
      .order('totale', { ascending: false })
      .order('nome')
    if (error) return
    const lista = ((data as RigaAnalita[]) ?? []).filter(conta)
    setRighe(lista)
    setFacce(await urlFacce(lista.map((r) => r.foto_path ?? '')))
  }, [])
  useRicaricaSu(['punti', 'profili', 'presenze'], carica)
  return { righe, facce }
}

// Punti per gioco, con i nomi da mostrare.
export type VoceAnalita = { id: 'tombola' | 'quiz' | 'ruota' | 'torneo' | 'altro'; nome: string; emoji: string; punti: number; nota?: string }

export function vociAnalita(r: RigaAnalita): VoceAnalita[] {
  return [
    { id: 'tombola', nome: 'Trombola', emoji: '🎱', punti: r.tombola },
    { id: 'quiz', nome: 'Squizz', emoji: '❓', punti: r.quiz, nota: notaSquizz(r) },
    { id: 'ruota', nome: 'Rota del Porcoddio', emoji: '🎡', punti: r.ruota },
    { id: 'torneo', nome: 'Torneo', emoji: '🥊', punti: r.torneo },
    { id: 'altro', nome: 'Punti a mano', emoji: '✋', punti: r.altro },
  ]
}

// "42 punti, 3° posto" (il grezzo del Squizz accanto al punteggio che conta in Analità).
export function notaSquizz(r: RigaAnalita): string | undefined {
  if (r.quiz_posizione == null) return r.quiz_grezzo ? `${r.quiz_grezzo} punti, fuori gara` : undefined
  return `${r.quiz_grezzo} ${r.quiz_grezzo === 1 ? 'punto' : 'punti'}, ${r.quiz_posizione}° posto`
}

export function conSegno(n: number): string {
  return n > 0 ? `+${n}` : `${n}`
}
