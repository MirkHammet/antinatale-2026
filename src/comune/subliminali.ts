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

/** Dove vanno le bestemmie: al posto di una riga vuota (`sostituisci`) o in una riga sottile aggiunta dopo un verso (`dopo`). */
export type Posizioni = { sostituisci: Map<number, string>; dopo: Map<number, string> }

/** Nei testi senza righe vuote (sono quasi due su tre): una bestemmia ogni tanti versi, in una riga sottile aggiunta. */
const VERSI_PER_RIGA = 12

/**
 * Righe che ricevono una bestemmia. Candidate: righe vuote singole tra due versi (mai in testa o in coda, mai dentro un
 * gruppo di righe vuote), quindi due scelte non sono mai di fila. Quante: una ogni 5 candidate, almeno 1 se ce n'è una,
 * al massimo 2; una per ciascun tratto uguale del testo, così sono distanziate. Se il testo non ha righe vuote, la
 * bestemmia va in una riga sottile (alta come una riga vuota) tra due versi: una ogni 12 versi, al massimo 2.
 */
export function righeSubliminali(righe: string[], { seme, bestemmie }: Subliminale): Posizioni {
  const pos: Posizioni = { sostituisci: new Map(), dopo: new Map() }
  if (!bestemmie.length) return pos
  const vuota = (i: number) => !righe[i]?.trim()
  let candidate: number[] = []
  for (let i = 1; i < righe.length - 1; i++) if (vuota(i) && !vuota(i - 1) && !vuota(i + 1)) candidate.push(i)
  let quante = Math.min(MASSIMO, Math.max(1, Math.floor(candidate.length / OGNI)))
  let dove = pos.sostituisci
  if (!candidate.length) {
    // Spazi tra due versi, lontani da inizio e fine.
    for (let i = 2; i < righe.length - 3; i++) if (!vuota(i) && !vuota(i + 1)) candidate.push(i)
    const versi = righe.filter((r) => r.trim()).length
    quante = Math.min(MASSIMO, Math.floor(versi / VERSI_PER_RIGA), candidate.length)
    dove = pos.dopo
  }
  if (!quante) return pos
  const caso = generatore(hash(seme))
  const tratto = candidate.length / quante
  const usate = new Set<number>()
  for (let k = 0; k < quante; k++) {
    const da = Math.floor(k * tratto)
    const a = Math.max(da + 1, Math.floor((k + 1) * tratto))
    const riga = candidate[da + Math.floor(caso() * (a - da))]
    let b = Math.floor(caso() * bestemmie.length)
    while (usate.has(b) && usate.size < bestemmie.length) b = (b + 1) % bestemmie.length
    usate.add(b)
    dove.set(riga, bestemmie[b])
  }
  return pos
}
