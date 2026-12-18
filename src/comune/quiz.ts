import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'
import { urlFacce } from './grafica'
import { CAMPI_GADGET, type GadgetVinto } from './Gadget'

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
  const [tentativo, setTentativo] = useState(0)

  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('quiz_round')
      .select('*')
      .neq('stato', 'annullato')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle()
    // Se la richiesta fallisce (timeout, rete) si tiene lo stato di prima: meglio una schermata vecchia di un secondo
    // che una schermata vuota nel mezzo di una domanda. Il prossimo evento realtime riprova.
    if (error) {
      setPronto(true)
      window.setTimeout(() => setTentativo((n) => n + 1), 2000)
      return
    }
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
    if (!s.error) setSoluzione((s.data as unknown as SoluzioneQuiz | null) ?? null)
    if (!q.error) setRisposte((q.data as unknown as RispostaQuiz[]) ?? [])
    setPronto(true)
  }, [])

  useRicaricaSu(['quiz_round', 'quiz_risposte'], carica, [tentativo])
  return { round, soluzione, risposte, pronto, ricarica: carica }
}

// Classifica grezza del Squizz (punti per risposta, dalla vista generale). In Analità conta invece la posizione
// (colonna quiz della vista, normalizzata): qui quiz è il grezzo, letto dalla colonna quiz_grezzo.
export type RigaClassificaQuiz = { profilo_id: string; nome: string; soprannome: string | null; foto_path: string | null; quiz: number }
export function useClassificaQuiz(limite = 10): RigaClassificaQuiz[] {
  const [righe, setRighe] = useState<RigaClassificaQuiz[]>([])
  const carica = useCallback(async () => {
    const { data } = await supabase
      .from('classifica_generale')
      .select('profilo_id, nome, soprannome, foto_path, quiz:quiz_grezzo')
      .gt('quiz_grezzo', 0)
      .order('quiz_grezzo', { ascending: false })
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

// Serie di round in corso (riga unica quiz_serie).
export type SerieQuiz = {
  attiva: boolean
  tipo: 'brano' | 'verso' | 'lore' | 'misto'
  filoni: string[]
  totale: number
  fatte: number
  tempo_s: number
  pausa_s: number
  errore: string | null
}
export function useSerieQuiz(): SerieQuiz | null {
  const [serie, setSerie] = useState<SerieQuiz | null>(null)
  const carica = useCallback(async () => {
    const { data, error } = await supabase.from('quiz_serie').select('*').eq('id', 1).maybeSingle()
    if (!error) setSerie((data as SerieQuiz | null) ?? null)
  }, [])
  useRicaricaSu(['quiz_serie'], carica)
  return serie
}

// Motore dello Squizz: regia e TV chiamano quiz_tick ogni secondo mentre c'è un round aperto o una serie.
// La funzione chiude il round scaduto e, finita la pausa, lancia il prossimo (idempotente, con lock nel DB).
export function useMotoreQuiz(round: RoundQuiz | null, serie: SerieQuiz | null) {
  const acceso = round?.stato === 'aperto' || !!serie?.attiva
  useEffect(() => {
    if (!acceso) return
    // Attenzione: le chiamate di supabase-js partono solo con then/await.
    let inVolo = false
    const t = window.setInterval(() => {
      if (inVolo) return
      inVolo = true
      supabase.rpc('quiz_tick').then(() => { inVolo = false }, () => { inVolo = false })
    }, 1000)
    return () => window.clearInterval(t)
  }, [acceso])
}

// Secondi alla prossima domanda della serie (dopo la chiusura del round), per TV e telefoni.
export function useProssimaTra(round: RoundQuiz | null, serie: SerieQuiz | null): number | null {
  const attiva = !!serie?.attiva && round?.stato !== 'aperto' && !!round?.chiuso_il && serie.fatte < serie.totale
  const fine = attiva ? new Date(round!.chiuso_il!).getTime() + serie!.pausa_s * 1000 : null
  const [ora, setOra] = useState(() => Date.now())
  useEffect(() => {
    if (!attiva) return
    const t = window.setInterval(() => setOra(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [attiva])
  if (!fine) return null
  return Math.max(0, Math.ceil((fine - ora) / 1000))
}

// Preferenza salvata sul dispositivo (localStorage), condivisa tra i componenti che usano la stessa chiave.
const EVENTO_PREFERENZA = 'antinatale-preferenza'
function leggiPreferenza<T>(chiave: string, iniziale: T): T {
  try {
    const v = localStorage.getItem(chiave)
    return v === null ? iniziale : (JSON.parse(v) as T)
  } catch {
    return iniziale
  }
}
export function usePreferenza<T>(chiave: string, iniziale: T): [T, (v: T) => void] {
  const [valore, setValore] = useState<T>(() => leggiPreferenza(chiave, iniziale))
  useEffect(() => {
    const aggiorna = (e: Event) => {
      if ((e as CustomEvent<string>).detail === chiave) setValore(leggiPreferenza(chiave, iniziale))
    }
    window.addEventListener(EVENTO_PREFERENZA, aggiorna)
    return () => window.removeEventListener(EVENTO_PREFERENZA, aggiorna)
    // iniziale è un valore semplice: basta la chiave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiave])
  const imposta = useCallback((v: T) => {
    setValore(v)
    try { localStorage.setItem(chiave, JSON.stringify(v)) } catch { /* niente */ }
    window.dispatchEvent(new CustomEvent(EVENTO_PREFERENZA, { detail: chiave }))
  }, [chiave])
  return [valore, imposta]
}

// URL firmati delle facce (bucket privato), per le classifiche con la foto.
export function useFacce(percorsi: (string | null | undefined)[]): Record<string, string> {
  const chiave = [...new Set(percorsi.filter(Boolean) as string[])].sort().join('|')
  const [facce, setFacce] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!chiave) return
    let vivo = true
    urlFacce(chiave.split('|')).then((f) => { if (vivo) setFacce(f) })
    return () => { vivo = false }
  }, [chiave])
  return facce
}

// Esito dello Squizz (riga unica quiz_esito): la regia lo conclude con quiz_concludi e lo riapre con quiz_riapri.
// classifica = classifica grezza dei partecipanti congelata alla conclusione.
export type RigaEsitoQuiz = {
  profilo_id: string
  nome: string
  soprannome: string | null
  foto_path: string | null
  grezzo: number
  posizione: number | null
}
export type EsitoQuiz = {
  concluso: boolean
  vincitore_id: string | null
  punti_vincitore: number | null
  sorteggiato: boolean
  pari_merito: number
  gadget_esaurito: boolean
  classifica: RigaEsitoQuiz[]
  concluso_il: string | null
  vincitore: { nome: string; soprannome: string | null; foto_path: string | null } | null
  gadget: GadgetVinto | null
}
export function useEsitoQuiz(): EsitoQuiz | null {
  const [esito, setEsito] = useState<EsitoQuiz | null>(null)
  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('quiz_esito')
      .select(`concluso, vincitore_id, punti_vincitore, sorteggiato, pari_merito, gadget_esaurito, classifica, concluso_il,
        vincitore:vincitore_id (nome, soprannome, foto_path), gadget:gadget_id (${CAMPI_GADGET})`)
      .eq('id', 1)
      .maybeSingle()
    if (!error) setEsito((data as unknown as EsitoQuiz | null) ?? null)
  }, [])
  useRicaricaSu(['quiz_esito', 'gadget_assegnati'], carica)
  return esito
}
