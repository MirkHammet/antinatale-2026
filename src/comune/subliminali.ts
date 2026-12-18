import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Bestemmie subliminali (solo pagina Live dei telefoni, mai TV né Dita).
// Le bestemmie arrivano dal DB (rpc subliminali: bestemmie preferite dei partecipanti + voci "bestemmia" della
// Trombola), mai scritte nel repository. La scelta è deterministica per testo: stesso seme, stesse righe, stesse bestemmie.

/** Una riga vuota su 5 tra le strofe, al massimo 2 per canzone. */
const OGNI = 5
const MASSIMO = 2

export type Subliminale = { seme: string; bestemmie: string[] }

let inCorso: Promise<string[]> | null = null
function carica(): Promise<string[]> {
  inCorso ??= Promise.resolve(supabase.rpc('subliminali')).then(({ data, error }) => {
    if (error) {
      inCorso = null
      return []
    }
    return ((data as string[] | null) ?? []).filter((t) => typeof t === 'string' && t.trim())
  })
  return inCorso
}

/** Elenco delle bestemmie, caricato una volta sola per sessione. */
export function useBestemmie(): string[] {
  const [bestemmie, setBestemmie] = useState<string[]>([])
  useEffect(() => {
    let vivo = true
    carica().then((b) => vivo && setBestemmie(b))
    return () => {
      vivo = false
    }
  }, [])
  return bestemmie
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function generatore(seme: number) {
  let a = seme
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Righe vuote (indice in `righe`) che ricevono una bestemmia. Candidate: righe vuote singole tra due versi
 * (mai in testa o in coda, mai dentro un gruppo di righe vuote), quindi due scelte non sono mai di fila.
 * Quante: una ogni 5 candidate, al massimo 2; una per ciascun tratto uguale del testo, così sono distanziate.
 */
export function righeSubliminali(righe: string[], { seme, bestemmie }: Subliminale): Map<number, string> {
  const scelte = new Map<number, string>()
  if (!bestemmie.length) return scelte
  const vuota = (i: number) => !righe[i]?.trim()
  const candidate: number[] = []
  for (let i = 1; i < righe.length - 1; i++) if (vuota(i) && !vuota(i - 1) && !vuota(i + 1)) candidate.push(i)
  const quante = Math.min(MASSIMO, Math.floor(candidate.length / OGNI))
  if (!quante) return scelte
  const caso = generatore(hash(seme))
  const tratto = candidate.length / quante
  const usate = new Set<number>()
  for (let k = 0; k < quante; k++) {
    const da = Math.floor(k * tratto)
    const a = Math.floor((k + 1) * tratto)
    const riga = candidate[da + Math.floor(caso() * (a - da))]
    let b = Math.floor(caso() * bestemmie.length)
    while (usate.has(b) && usate.size < bestemmie.length) b = (b + 1) % bestemmie.length
    usate.add(b)
    scelte.set(riga, bestemmie[b])
  }
  return scelte
}
