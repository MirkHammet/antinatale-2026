// Tipi e costanti della ruota della fortuna, condivisi da ospiti, regia e TV.
export type Spicchio = {
  id: number
  ordine: number
  tipo: 'premio' | 'penitenza' | 'punti'
  etichetta: string
  punti: number | null
  colore: string
  attivo: boolean
}

export type Turno = {
  id: number
  profilo_id: string
  stato: 'in_corso' | 'concluso' | 'annullato'
  creato_il: string
  concluso_il: string | null
}

export type Giro = {
  id: number
  turno_id: number
  profilo_id: string
  numero: number
  spicchio_id: number
  tipo: 'premio' | 'penitenza' | 'punti'
  premio_id: number | null
  penitenza_id: number | null
  punti: number | null
  probabilita_premio: number
  forza: number
  creato_il: string
  premio_annullato_il: string | null
}

export type PremioStato = {
  id: number
  nome: string
  descrizione: string | null
  emoji: string
  quantita: number
  attivo: boolean
  assegnati: number
  rimasti: number
}

export type Penitenza = { id: number; testo: string; attiva: boolean }

// Quanto dura l'animazione sulla TV: il telefono svela l'esito solo dopo. Il database rifiuta un nuovo giro
// prima di 9 secondi dal precedente.
export const DURATA_GIRO_MS = 7500

export const PROBABILITA = [0.25, 0.4, 0.6, 1]
export function probabilitaGiro(numero: number): number {
  return PROBABILITA[Math.min(Math.max(numero, 1), 4) - 1]
}

// Testo dell'esito di un giro, uguale su TV, telefono e regia.
export function descriviEsito(
  g: Giro,
  premi: Map<number, PremioStato>,
  penitenze: Map<number, Penitenza>,
): { titolo: string; dettaglio: string } {
  if (g.tipo === 'premio') {
    const p = g.premio_id ? premi.get(g.premio_id) : undefined
    if (g.premio_annullato_il) return { titolo: 'PREMIO ANNULLATO', dettaglio: `${p?.nome ?? 'Il premio'} è tornato in palio.` }
    return { titolo: `${p?.emoji ?? '🎁'} HAI VINTO!`, dettaglio: p?.nome ?? 'Un premio' }
  }
  if (g.tipo === 'punti') {
    const n = g.punti ?? 0
    return { titolo: n >= 0 ? `+${n} PUNTI` : `${n} PUNTI`, dettaglio: n >= 0 ? 'Culo sfacciato.' : 'Dio ti ha visto.' }
  }
  const pen = g.penitenza_id ? penitenze.get(g.penitenza_id) : undefined
  return { titolo: '😈 PENITENZA', dettaglio: pen?.testo ?? 'La decide il gruppo.' }
}

