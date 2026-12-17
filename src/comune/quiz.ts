import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'

// Dati del quiz condivisi da ospiti, regia e TV. Le regole (una risposta, soluzione nascosta, punti)
// stanno nelle funzioni SQL della migrazione quiz: qui si legge e basta.

export type RoundQuiz = {
  id: number
  numero: number
  tipo: 'brano' | 'verso' | 'lore'
  stato: 'aperto' | 'chiuso' | 'annullato'
  domanda: string | null
  opzioni: string[]
  risposte: number
  aperto_il: string
  scade_il: string
  chiuso_il: string | null
}

export type SoluzioneQuiz = {
  round_id: number
  corretta: number
  brano_id: string | null
  inizio_s: number | null
  durata_s: number | null
  brano: { titolo: string; gruppo: string; album: { titolo: string } | null } | null
}

export type RispostaQuiz = {
  round_id: number
  profilo_id: string
  scelta: number
  tempo_ms: number
  creato_il: string
  corretta: boolean | null
  posizione: number | null
  punti: number | null
  profilo: { nome: string; soprannome: string | null; foto_path: string | null } | null
}

export const LETTERE = ['A', 'B', 'C', 'D'] as const
export const NOMI_TIPO = { brano: 'Indovina il brano', verso: 'Completa il verso', lore: 'Domanda da veri fan' } as const

export function secondi(ms: number): string {
  return `${(ms / 1000).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`
}

export function nomeDi(p: RispostaQuiz['profilo']): string {
  if (!p) return '?'
  return p.soprannome ? `${p.nome} (${p.soprannome})` : p.nome
}

// Ultimo round non annullato, con soluzione e risposte che la RLS ci lascia vedere.
export function useRoundQuiz() {
  const [round, setRound] = useState<RoundQuiz | null>(null)
  const [soluzione, setSoluzione] = useState<SoluzioneQuiz | null>(null)
  const [risposte, setRisposte] = useState<RispostaQuiz[]>([])
  const [pronto, setPronto] = useState(false)

  const carica = useCallback(async () => {
    const { data } = await supabase
      .from('quiz_round')
      .select('*')
      .neq('stato', 'annullato')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle()
    const r = (data as RoundQuiz | null) ?? null
    if (!r) {
      setRound(null)
      setSoluzione(null)
      setRisposte([])
      setPronto(true)
      return
    }
    const [s, q] = await Promise.all([
      supabase
        .from('quiz_soluzioni')
        .select('round_id, corretta, brano_id, inizio_s, durata_s, brano:brano_id (titolo, gruppo, album:album_id (titolo))')
        .eq('round_id', r.id)
        .maybeSingle(),
      supabase
        .from('quiz_risposte')
        .select('*, profilo:profilo_id (nome, soprannome, foto_path)')
        .eq('round_id', r.id)
        .order('tempo_ms'),
    ])
    setRound(r)
    setSoluzione((s.data as unknown as SoluzioneQuiz | null) ?? null)
    setRisposte((q.data as unknown as RispostaQuiz[]) ?? [])
    setPronto(true)
  }, [])

  useRicaricaSu(['quiz_round', 'quiz_risposte'], carica)
  return { round, soluzione, risposte, pronto, ricarica: carica }
}

// Classifica dei punti del quiz (dalla vista generale).
export type RigaClassificaQuiz = { profilo_id: string; nome: string; soprannome: string | null; quiz: number }
export function useClassificaQuiz(limite = 10): RigaClassificaQuiz[] {
  const [righe, setRighe] = useState<RigaClassificaQuiz[]>([])
  const carica = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_generale')
      .select('profilo_id, nome, soprannome, quiz')
      .gt('quiz', 0)
      .order('quiz', { ascending: false })
      .limit(limite)
    setRighe((data as RigaClassificaQuiz[]) ?? [])
  }, [limite])
  useRicaricaSu(['punti'], carica)
  return righe
}

// Secondi che mancano alla scadenza, aggiornati 4 volte al secondo.
export function useSecondiRimasti(scade: string | null | undefined, attivo: boolean): number | null {
  const [ora, setOra] = useState(() => Date.now())
  useEffect(() => {
    if (!attivo) return
    const t = window.setInterval(() => setOra(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [attivo])
  if (!scade || !attivo) return null
  return Math.max(0, Math.ceil((new Date(scade).getTime() - ora) / 1000))
}

// Regia e TV chiudono da sole il round alla scadenza (la funzione è idempotente).
export function useChiusuraAutomatica(round: RoundQuiz | null) {
  useEffect(() => {
    if (!round || round.stato !== 'aperto') return
    const attesa = Math.max(0, new Date(round.scade_il).getTime() - Date.now()) + 1500
    const t = window.setTimeout(() => {
      supabase.rpc('quiz_chiudi', { round_id: round.id })
    }, attesa)
    return () => window.clearTimeout(t)
  }, [round?.id, round?.stato, round?.scade_il])
}
